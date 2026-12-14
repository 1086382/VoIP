const { setTimeout: delay } = require("node:timers/promises");
const Message = require("../model/message.model");
const Setting = require("../model/setting.model");
const provider = require("./didforsale.helper");
const images = require("./didforsale-media");

// A callback is only a hint. Derive content, attachment locations and delivery
// state from a separate authenticated read of that exact carrier reference.
async function processEvent(body, receiptOnly, emit) {
  const receipt = body?.deliveryReceipt;
  const reference = provider.identifier(body?.referenceid);
  const from = provider.normalize(body?.from);
  const to = provider.normalize(Array.isArray(body?.to) && body.to.length === 1 ? body.to[0] : body?.to);
  if (typeof receipt !== "boolean" || (receiptOnly && !receipt) || !from || !to ||
      !reference || !/^[A-Za-z0-9_-]+$/.test(reference)) return 400;
  const profile = await Setting.findOne({ type: "didforsale", number: receipt ? from : to })
    .select("+didforsale_key +didforsale_token");
  const auth = profile && provider.credentials(profile);
  if (!auth) return 403;
  const scope = { user: profile.user, setting: profile._id, type: receipt ? "send" : "receive",
    number: receipt ? to : from, telnyx_number: profile.number };
  const filter = { ...scope, didforsale_reference: reference };
  if (!receipt && await Message.exists(filter)) return 200;

  for (const wait of [0, 350, 1000]) {
    if (wait) await delay(wait);
    const record = await provider.detail(auth, reference);
    // A profile may have been disconnected while verification was in flight.
    if (!await Setting.exists({ _id: profile._id, user: profile.user, type: "didforsale", number: profile.number })) return 403;
    if (!record) continue;
    if (provider.identifier(record.referenceid) !== reference ||
        provider.normalize(String(record.sender)) !== from ||
        provider.normalize(String(record.reciever ?? record.receiver)) !== to ||
        String(record.direction).toLowerCase() !== (receipt ? "outbound" : "inbound")) return 403;
    if (!receipt) {
      const text = record.message ?? "";
      if (typeof text !== "string" || (body.text != null && body.text !== text)) return 403;
      const urls = record.media_urls || [];
      if (!Array.isArray(urls) || urls.length > 5 || !urls.every(url => typeof url === "string")) return 422;
      if (!text.trim() && !urls.length) return 422;
      await receive(filter, text, urls, emit);
      return 200;
    }

    const status = String(record.status).toLowerCase();
    if (!["delivered", "failed", "undelivered"].includes(status)) continue;
    const smsId = provider.identifier(record.sms_id);
    const match = smsId ? { ...scope, $or: [
      { didforsale_reference: reference }, { didforsale_reference: null, didforsale_sms_id: smsId }
    ] } : filter;
    const row = await Message.findOne(match);
    if (!row) continue; // Receipt may precede the send response.
    if (row.didforsale_sms_id && smsId && smsId !== row.didforsale_sms_id) return 403;
    const updated = await Message.updateOne({ _id: row._id, ...scope, status: "sent" },
      { $set: { status, didforsale_reference: reference } });
    if (updated.modifiedCount) emit(String(profile.user), { type: "status", id: String(row._id), status });
    return 200;
  }
  return 503;
}

async function receive(filter, message, urls, emit) {
  const files = await images.store(urls);
  const fields = { sid: filter.didforsale_reference, message, isview: "false", status: "received",
    media: JSON.stringify(files.map(path => "/" + path)) };
  let result;
  try {
    result = await Message.updateOne(filter, { $setOnInsert: fields }, { upsert: true });
  } catch (error) {
    if (error.code !== 11000 || !await Message.exists(filter)) throw error;
  }
  if (!result?.upsertedCount) return images.discard(files);
  emit(String(filter.user), { ...fields, type: "receive", isview: false, toUser: filter.user,
    number: filter.number, telnyx_number: filter.telnyx_number,
    notificationId: filter.setting + ":" + fields.sid });
}

function callback(receiptOnly) {
  return async (req, res) => {
    if (!req.is("application/json") || !req.rawBody || req.rawBody.length > 65536) return res.sendStatus(400);
    try {
      const code = await processEvent(req.body, receiptOnly,
        (room, event) => global.io.to(room).emit("user_message", event));
      return res.sendStatus(code);
    } catch {
      return res.sendStatus(503);
    }
  };
}

module.exports = { callback, processEvent };
