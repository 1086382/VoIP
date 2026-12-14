const base = "https://api.didforsale.com/didforsaleapi/index.php/api/V4";

function normalize(value) {
  const digits = typeof value === "string" ? value.replace(/[ ().-]/g, "") : "";
  const match = /^(?:\+?1)?([2-9]\d{2}[2-9]\d{6})$/.exec(digits);
  return match ? "+1" + match[1] : null;
}

function credentials(input) {
  const fields = [input.didforsale_key, input.didforsale_token];
  if (!fields.every(v => typeof v === "string" && /^[!-~]{1,512}$/.test(v.trim()) &&
      !v.trim().startsWith("enc:v1:")) || fields[0].includes(":")) return null;
  return fields.map(v => v.trim());
}

async function request(path, auth, body) {
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(12000),
    headers: {
      Authorization: "Basic " + Buffer.from(auth.join(":")).toString("base64"),
      "Content-Type": "application/json", Accept: "application/json"
    },
    body: JSON.stringify(body)
  });
  if (!response.ok) throw Object.assign(new Error("HTTP failure"), { status: response.status });
  const result = await response.json();
  if (result?.status !== true) {
    throw Object.assign(new Error("API failure"), { rejected: result?.status === false });
  }
  return result;
}

async function inventory(auth) {
  const numbers = new Set();
  const seen = new Set();
  let page = 1;
  while (seen.size < 20) {
    seen.add(page);
    const result = await request("/products/inventory", auth, { next_page: page });
    if (!Array.isArray(result.did)) throw new Error("Invalid inventory");
    for (const item of result.did) {
      const number = normalize(String(item.did));
      if (number && item.sms_enable === "y") numbers.add(number);
    }
    page = Number(result.next_page);
    if (result.next_page == null || seen.has(page)) return [...numbers];
    if (!Number.isSafeInteger(page) || page < 1) break;
  }
  throw new Error("Incomplete inventory");
}

function identifier(value) {
  if (Number.isSafeInteger(value)) return String(value);
  return typeof value === "string" && /^[!-~]{1,200}$/.test(value) ? value : null;
}

async function detail(auth, id) {
  if (!/^[a-zA-Z0-9_-]{1,200}$/.test(id)) throw new Error("Invalid reference");
  const result = await request("/SMS/detail/" + id, auth);
  return result.sms_cdr;
}

async function send(auth, from, to, text, media = []) {
  const origin = process.env.BASE_URL?.trim().replace(/\/+$/, "");
  const data = await request("/SMS/SingleSend", auth, {
    from: from.slice(1), to: to.slice(1), text, delivery_receipt: "y",
    ...(origin?.startsWith("https://") && { delivery_receipt_url: origin + "/api/setting/sms-status/didforsale" }),
    ...(media.length && { media_urls: media })
  });
  const reference = identifier(data.referenceid);
  const smsId = identifier(data.sms_id);
  if ((!reference && !smsId) || (data.sms_status && data.sms_status !== "SENT")) {
    throw new Error("Unconfirmed submission");
  }
  return { sid: reference || smsId, didforsale_reference: reference, didforsale_sms_id: smsId };
}

module.exports = { credentials, inventory, normalize, send, identifier, detail };
