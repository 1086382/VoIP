const Setting = require("../model/setting.model");
const Message = require("../model/message.model");
const images = require("../helper/didforsale-media");
const provider = require("../helper/didforsale.helper");

function fail(res, message, code = 400) {
  return res.status(code).json({ status: false, message });
}

function lookupError(res, error) {
  const message = [401, 403].includes(error.status) ? "DIDForSale rejected the credentials."
    : error.status === 429 ? "DIDForSale rate-limited the lookup. Try again later."
    : "Could not verify DIDForSale numbers. Check your credentials and try again.";
  return fail(res, message, 502);
}

exports.lookup = async (req, res) => {
  const auth = provider.credentials(req.body);
  if (!auth) return fail(res, "Enter the DIDForSale API key and access token.");
  try {
    const numbers = await provider.inventory(auth);
    return res.json({ status: true, message: "Numbers retrieved.", data: numbers.map(phoneNumber => ({ phoneNumber })) });
  } catch (error) {
    return lookupError(res, error);
  }
};

exports.save = async (req, res) => {
  const { setting, profile, number } = req.body;
  if (typeof profile !== "string" || !profile.trim() || typeof setting !== "string") {
    return fail(res, "Enter a profile name.");
  }
  try {
    const filter = { _id: setting, user: req.user.id };
    const current = await Setting.findOne(filter);
    if (!current || (current.type !== "didforsale" &&
        (current.type !== "telnyx" || current.number || current.api_key || current.setting || current.sip_id))) {
      return fail(res, "Use an empty profile or an existing DIDForSale profile.");
    }
    const updates = { profile: profile.trim(), type: "didforsale" };
    if (req.body.didforsale_key || req.body.didforsale_token || (number && number !== current.number)) {
      const auth = provider.credentials(req.body);
      const did = provider.normalize(number);
      if (!auth || !did) return fail(res, "Enter both credentials and select a valid number.");
      let numbers;
      try {
        numbers = await provider.inventory(auth);
      } catch (error) {
        return lookupError(res, error);
      }
      if (!numbers.includes(did)) return fail(res, "Choose an SMS-enabled number from this account.");
      if (await Setting.exists({ number: did, _id: { $ne: current._id } })) {
        return fail(res, "Number already assigned to another profile.");
      }
      Object.assign(updates, { number: did, didforsale_key: auth[0], didforsale_token: auth[1] });
    } else if (current.type !== "didforsale") {
      return fail(res, "Enter both credentials and select a number.");
    }
    const saved = await Setting.findOneAndUpdate(
      { ...filter, type: current.type, number: current.number ?? null },
      { $set: updates }, { returnDocument: "after", runValidators: true }
    );
    if (!saved) return fail(res, "Profile changed. Reopen settings.");
    return res.json({ status: true, data: saved });
  } catch (error) {
    return fail(res, error.code === 11000 ? "Number already assigned." : "Could not save DIDForSale settings.");
  }
};

exports.send = async (req, res, profile) => {
  const { numbers, message, media = [] } = req.body;
  if (typeof message !== "string" || !await images.outbound(media, profile.user) || (!message.trim() && !media.length)) {
    return fail(res, "Provide text or up to five uploaded JPEG, PNG or GIF images over HTTPS.");
  }
  const recipients = Array.isArray(numbers) ? [...new Set(numbers.map(provider.normalize))] : [];
  if (!recipients.length || recipients.includes(null)) return fail(res, "Check all North American numbers.");
  const auth = provider.credentials(profile);
  const from = provider.normalize(profile.number);
  if (!auth || !from) return fail(res, "Configure DIDForSale in Profile Settings.");
  const data = [], failures = [];
  for (const number of recipients) {
    try {
      const ids = await provider.send(auth, from, number, message, media);
      data.push(await Message.create({
        ...ids, user: profile.user, setting: profile._id, number, telnyx_number: from,
        type: "send", status: "sent", isview: "true", message, media: JSON.stringify(media)
      }));
    } catch (error) {
      const reason = error.rejected || [400, 401, 403, 429].includes(error.status)
        ? "rejected" : "unknown delivery outcome";
      failures.push({ number, reason });
    }
  }
  return res.json({ status: !failures.length, data, failures,
    message: failures.length ? "Check the provider report before retrying." : "Submitted to DIDForSale." });
};
