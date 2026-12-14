// Internal processing only. Never mount this as an HTTP handler. No verified
// DIDForSale callback authentication contract is available yet.
const Message = require("../model/message.model");
const { normalize, identifier } = require("./didforsale.helper");

async function applyVerifiedEvent(profile, event, emit) {
  const reference = identifier(event?.referenceid);
  const from = normalize(event?.from);
  if (profile?.type !== "didforsale" || !profile.number || !reference || !from ||
      (event.media_urls !== undefined && (!Array.isArray(event.media_urls) || event.media_urls.length))) {
    throw new Error("Invalid SMS event");
  }
  const scope = { user: profile.user, setting: profile._id, didforsale_reference: reference };
  if (event.deliveryReceipt === true) {
    const number = normalize(event.to);
    if (from !== profile.number || !number || !["DELIVERED", "FAILED"].includes(event.status)) {
      throw new Error("Invalid receipt");
    }
    const filter = { ...scope, type: "send", number, telnyx_number: from };
    const result = await Message.updateOne({ ...filter, status: "sent" }, { status: event.status.toLowerCase() });
    if (!result.matchedCount && !await Message.exists(filter)) throw new Error("Unmatched receipt");
    return;
  }
  if (event.deliveryReceipt !== false || !Array.isArray(event.to) || event.to.length !== 1 ||
      normalize(event.to[0]) !== profile.number || typeof event.text !== "string" || !event.text.trim()) {
    throw new Error("Invalid inbound message");
  }
  const filter = { ...scope, type: "receive" };
  const fields = { number: from, telnyx_number: profile.number, sid: reference,
    message: event.text, isview: "false", status: "received" };
  let result;
  try {
    result = await Message.updateOne(filter, { $setOnInsert: fields }, { upsert: true });
  } catch (error) {
    // Concurrent upserts can race on the unique profile/direction/reference index.
    if (error.code === 11000 && await Message.exists(filter)) return;
    throw error;
  }
  if (result.upsertedCount) {
    emit(String(profile.user), { ...fields, type: "receive", isview: false, toUser: profile.user,
      notificationId: profile._id + ":" + reference });
  }
}

module.exports = { applyVerifiedEvent };
