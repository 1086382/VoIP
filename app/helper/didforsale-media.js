const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const moment = require("moment");
const Media = require("../model/media.model");

const limit = 5 * 1024 * 1024;

async function outbound(media, user) {
  if (!Array.isArray(media) || media.length > 5) return false;
  if (!media.length) return true;
  const prefix = process.env.BASE_URL.trim().replace(/\/+$/, "") + "/";
  if (!prefix.startsWith("https://")) return false;
  const paths = [];
  for (const url of media) {
    if (typeof url !== "string" || !url.startsWith(prefix)) return false;
    const path = url.slice(prefix.length);
    if (!/^uploads\/\d{8}\/[a-f0-9]{48}\.(jpg|png|gif)$/.test(path)) return false;
    paths.push(path);
  }
  return await Media.countDocuments({ user, media: { $in: paths } }) === paths.length;
}

// Only URLs supplied by the authenticated detail endpoint reach this function.
// Do not forward API credentials, follow redirects or use arbitrary media hosts.
async function download(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !(url.hostname === "didforsale.com" || url.hostname.endsWith(".didforsale.com"))) {
    throw new Error("Untrusted media location");
  }
  const response = await fetch(url.href, {
    redirect: "error", signal: AbortSignal.timeout(8000), credentials: "omit"
  });
  const mime = response.headers.get("content-type")?.split(";")[0].toLowerCase();
  if (!response.ok || !["image/jpeg", "image/png", "image/gif"].includes(mime) ||
      Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw new Error("Unsupported media");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw new Error("Media too large");
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  const ext = mime === "image/jpeg" && bytes.subarray(0, 3).toString("hex") === "ffd8ff" ? "jpg"
    : mime === "image/png" && bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" ? "png"
    : mime === "image/gif" && /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString()) ? "gif" : null;
  if (!ext) throw new Error("Invalid image");
  return { bytes, ext };
}

async function store(urls) {
  if (!urls.length) return [];
  const files = await Promise.all(urls.map(download));
  const folder = "uploads/" + moment().format("MMDDYYYY");
  await fs.mkdir(folder, { recursive: true });
  const paths = [];
  try {
    for (const { bytes, ext } of files) {
      const path = folder + "/" + crypto.randomBytes(24).toString("hex") + "." + ext;
      await fs.writeFile(path, bytes, { flag: "wx" });
      paths.push(path);
    }
    return paths;
  } catch (error) {
    await discard(paths);
    throw error;
  }
}

async function discard(paths) {
  await Promise.all(paths.map(path => fs.unlink(path).catch(() => {})));
}

module.exports = { outbound, store, discard, download };
