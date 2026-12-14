// Run only against a fresh loopback MongoDB instance. No provider traffic.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
assert.match(process.env.DB || "", /^mongodb:\/\/127\.0\.0\.1:\d+\/voip_smoke$/);
process.env.DB += "_" + crypto.randomUUID();
process.env.CREDENTIALS_ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex");
process.env.BASE_URL = "https://example.invalid/";
const calls = [];
require.cache[require.resolve("telnyx")] = { loaded: true, exports: () => ({
  messages: { create: async params => {
    assert.equal(params.webhook_url, process.env.BASE_URL + "api/setting/sms-status/telnyx");
    return { data: { id: "telnyx-test" } };
  } }
}) };
const Setting = require("../app/model/setting.model");
const Message = require("../app/model/message.model");
const controller = require("../app/controller/setting.controller");
const { processEvent } = require("../app/helper/didforsale-events");
const { displayName, contactIndex } = require("../frontend/src/contacts.mjs");
const user = new mongoose.Types.ObjectId();
const did = "+12025550111", peer = "+12025550104";
const key = crypto.randomUUID(), token = crypto.randomUUID();
const auth = { didforsale_key: key, didforsale_token: token };

const Media = require("../app/model/media.model");
const records = {};
const imageUrl = "https://media.didforsale.com/mock.png";
global.fetch = async (url, options) => {
  if (url === imageUrl) {
    assert.equal(options.redirect, "error");
    assert.equal(options.headers, undefined);
    return new Response(Buffer.from("89504e470d0a1a0a", "hex"), { headers: { "content-type": "image/png" } });
  }
  if (options.method === "GET") {
    assert.ok(url.startsWith("https://api.didforsale.com/didforsaleapi/index.php/api/V4/SMS/detail/"));
    assert.ok(options.headers.Authorization === "Basic " + Buffer.from(key + ":" + token).toString("base64"));
    return Response.json({ status: true, sms_cdr: records[url.split("/").pop()] });
  }
  const body = JSON.parse(options.body);
  calls.push(body);
  assert.equal(options.method, "POST");
  assert.equal(options.redirect, "error");
  assert.ok(options.headers.Authorization === "Basic " + Buffer.from(key + ":" + token).toString("base64"));
  const base = "https://api.didforsale.com/didforsaleapi/index.php/api/V4";
  if (url === base + "/products/inventory") {
    const row = body.next_page === 1 ? { did: "12025550112", sms_enable: "n" }
      : { did: did.slice(1), sms_enable: "y", sms_forward: "private" };
    return { ok: true, json: async () => ({ status: true, next_page: 2, did: [row] }) };
  }
  assert.equal(url, base + "/SMS/SingleSend");
  assert.equal(body.delivery_receipt, "y");
  assert.equal(body.delivery_receipt_url, "https://example.invalid/api/setting/sms-status/didforsale");
  if (body.media_urls) return Response.json({ status: true, sms_id: "sms2", referenceid: "ref2" });
  assert.equal(body.from, did.slice(1));
  if (body.to.endsWith("5")) return { ok: true, json: async () => ({ status: false, message: "private" }) };
  if (body.to.endsWith("6")) throw Error("timeout");
  return { ok: true, json: async () => ({ status: true, sms_status: "SENT", sms_id: "sms1", referenceid: "ref1" }) };
};

async function invoke(method, body, expected = 200, type = "didforsale") {
  let code = 200, output;
  const res = {
    status(n) { code = n; return this; },
    sendStatus(n) { code = n; },
    send(value) { output = JSON.parse(JSON.stringify(value)); },
    json(value) { this.send(value); }
  };
  await controller[method]({ user: { id: String(user) }, body, params: { type } }, res);
  assert.equal(code, expected);
  const serialized = JSON.stringify(output) || "";
  assert.ok(![key, token, "enc:v1:", "private"].some(secret => serialized.includes(secret)));
  return output;
}

async function main() {
  await Promise.all([Setting.init(), Message.init()]);
  const profile = await Setting.create({ user, profile: "Test" });
  const type = "didforsale", setting = String(profile._id);
  const save = { ...auth, type, setting, profile: "DFS", number: did };
  const lookup = await invoke("getNumber", { ...auth, type });
  assert.deepEqual(lookup.data, [{ phoneNumber: did }]);
  assert.deepEqual(calls.map(c => c.next_page), [1, 2]);
  const other = await Setting.create({ user: new mongoose.Types.ObjectId() });
  await invoke("create", { ...save, setting: String(other._id) }, 400);
  await invoke("create", { ...save, number: "+12025550112" }, 400);
  await invoke("create", save);
  await invoke("create", { setting, type, profile: "Renamed" });
  const raw = await Setting.collection.findOne({ _id: profile._id });
  assert.ok([raw.didforsale_key, raw.didforsale_token].every(v => v.startsWith("enc:v1:")));
  const saved = (await invoke("getSetting", { setting })).data;
  assert.equal(saved.profile, "Renamed");
  const second = await Setting.create({ user });
  await invoke("create", { ...save, setting: String(second._id) }, 400);
  const send = { user, profile: saved, numbers: [peer, "(202) 555-0104", "2025550105", "2025550106"],
    message: "Synthetic", media: [] };
  await invoke("sendSms", { ...send, media: ["invalid"] }, 400);
  await invoke("sendSms", { ...send, numbers: ["invalid"] }, 400);
  await invoke("sendSms", { ...send, profile: other }, 400);
  const result = await invoke("sendSms", send);
  assert.equal(result.data.length, 1);
  assert.equal(result.data[0].didforsale_sms_id, "sms1");
  assert.deepEqual(result.failures.map(f => f.reason), ["rejected", "unknown delivery outcome"]);
  assert.equal(calls.filter(c => c.text).length, 3);
  const event = { from: peer.slice(1), to: [did.slice(1)], referenceid: "in1", deliveryReceipt: false, text: "Synthetic" };
  const receipt = { from: did, to: peer, referenceid: "ref1", deliveryReceipt: true, status: "DELIVERED" };
  for (const route of ["didforsale", "twilio", "unknown"]) {
    await invoke("receiveSms", event, 404, route);
    await invoke("smsStatus", receipt, 404, route);
  }
  assert.equal(await Message.countDocuments(), 1);
  assert.equal((await Message.findOne()).status, "sent");
  const alerts = [];
  const emit = (room, payload) => alerts.push([room, payload.notificationId]);
  records.in1 = { referenceid: "in1", sender: peer, reciever: did, direction: "inbound", message: "Synthetic" };
  records.ref1 = { referenceid: "ref1", sender: did, reciever: peer, direction: "outbound", status: "delivered", sms_id: "sms1" };
  assert.equal(await processEvent({ ...event, to: [peer] }, false, emit), 403);
  assert.equal(await processEvent({ ...event, text: "altered" }, false, emit), 403);
  assert.equal(await processEvent(event, true, emit), 400);
  assert.equal(await processEvent({ ...event, referenceid: "../" }, false, emit), 400);
  assert.equal(await processEvent({ ...event, from: "12025550117" }, false, emit), 403);
  assert.deepEqual(await Promise.all([1, 2].map(() => processEvent(event, false, emit))), [200, 200]);
  assert.deepEqual(alerts, [[String(user), setting + ":in1"]]);
  assert.equal(await processEvent({ ...receipt, status: "FAILED" }, true, emit), 200);
  records.ref1.status = "failed";
  assert.equal(await processEvent(receipt, false, emit), 200);
  assert.equal((await Message.findOne({ sid: "ref1" })).status, "delivered");
  const path = "uploads/12132026/" + "a".repeat(48) + ".png";
  const media = ["https://example.invalid/" + path];
  const mms = { ...send, numbers: [peer], media, message: "" };
  await Media.create({ user: other.user, media: path });
  await invoke("sendSms", mms, 400);
  await Media.create({ user, media: path });
  const submitted = await invoke("sendSms", mms);
  assert.equal(submitted.data[0].sid, "ref2");
  assert.deepEqual(calls.at(-1).media_urls, media);
  records.in2 = { ...records.in1, referenceid: "in2", media_urls: [imageUrl], message: "" };
  const incoming = { ...event, text: "", referenceid: "in2", media_urls: ["https://example.invalid/untrusted"] };
  assert.equal(await processEvent(incoming, false, emit), 200);
  const attachment = JSON.parse((await Message.findOne({ sid: "in2" })).media)[0];
  assert.match(attachment, /^\/uploads\/\d{8}\/[a-f0-9]{48}\.png$/);
  const fs = require("node:fs/promises");
  assert.equal((await fs.stat(attachment.slice(1))).size, 8);
  await fs.unlink(attachment.slice(1));
  records.in3 = { ...records.in2, referenceid: "in3", media_urls: ["https://example.invalid/untrusted"] };
  await assert.rejects(processEvent({ ...incoming, referenceid: "in3" }, false, emit), /Untrusted/);
  records.ref2 = { ...records.ref1, referenceid: "ref2", sms_id: "sms2", status: "failed" };
  assert.equal(await processEvent({ ...receipt, referenceid: "ref2" }, true, emit), 200);
  assert.equal((await Message.findOne({ sid: "ref2" })).status, "failed");
  const book = contactIndex([{ user: String(user), number: peer, first_name: "Alex" }], String(user));
  for (const row of await Message.find({ setting })) assert.equal(displayName(book, row.number), "Alex");
  await invoke("deleteKey", { profile_id: setting });
  const disconnected = await Setting.collection.findOne({ _id: profile._id });
  assert.equal(disconnected.didforsale_key, null);
  assert.equal(disconnected.didforsale_token, null);
  assert.equal(await Message.countDocuments({ setting }), 4);
  const telnyx = await Setting.create({ user, type: "telnyx", number: did, api_key: key });
  await invoke("create", { ...save, setting: String(telnyx._id) }, 400);
  const sent = await invoke("sendSms", { ...send, profile: telnyx, numbers: [peer] });
  assert.equal(sent.data[0].sid, "telnyx-test");
  console.log("PASS mocked DIDForSale profile, send, verified SMS/MMS and receipts, contacts and Telnyx send");
}
main().catch(error => { console.error(error.codeName, error.code, error.stack.split("\n").filter(line => line.includes(" at ")).join("\n")); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
