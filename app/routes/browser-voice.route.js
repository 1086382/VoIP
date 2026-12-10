const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const auth = require('../middleware/auth.middleware');

const e164 = /^\+[1-9]\d{1,14}$/;
const objectId = /^[0-9a-f]{24}$/i;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function getLine(profileId, number, rawConfig) {
    if (!rawConfig?.trim()) {
        return { unavailable: "TELNYX_BROWSER_VOICE is missing on the running server." };
    }
    let entries;
    try {
        const config = JSON.parse(rawConfig);
        if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error();
        entries = Object.entries(config).filter(([id]) => id.trim().toLowerCase() === profileId);
    } catch {
        return { unavailable: "TELNYX_BROWSER_VOICE must be a valid JSON object keyed by VoIP profile ID." };
    }
    if (entries.length !== 1) {
        return { unavailable: entries.length
            ? "TELNYX_BROWSER_VOICE contains duplicate entries for this profile."
            : "TELNYX_BROWSER_VOICE has no entry for this VoIP profile ID." };
    }
    const [, line] = entries[0];
    const credentialId = typeof line?.credentialId === "string" ? line.credentialId.trim().toLowerCase() : "";
    if (!uuid.test(credentialId)) {
        return { unavailable: "This profile needs a credentialId UUID from the Telnyx telephony credential." };
    }
    const apiKey = typeof line?.apiKey === "string" ? line.apiKey.trim() : "";
    if (!apiKey) {
        return { unavailable: "This profile needs an apiKey in TELNYX_BROWSER_VOICE." };
    }

    const numbers = line.callerIds ?? [number];
    const normalized = Array.isArray(numbers)
        ? numbers.map(id => typeof id === "string" ? id.trim().replace(/[\s().-]/g, "") : "")
        : [];
    const callerIds = normalized.length && normalized.every(id => e164.test(id))
        ? [...new Set(normalized)]
        : [];
    return { line: { credentialId, apiKey, callerIds } };
}

module.exports = (app, { settings = require('../model/setting.model'), request = fetch, getConfig = () => process.env.TELNYX_BROWSER_VOICE } = {}) => {
    const router = Router();
    router.use(auth, (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        next();
    });

    router.param('profileId', async (req, res, next, id) => {
        try {
            if (!objectId.test(id)) return res.status(404).json({ message: 'Voice profile unavailable.' });
            const profile = await settings.findOne({ _id: id, user: req.user.id, type: 'telnyx' })
                .select('number browser_voice_enabled browser_voice_caller_id');
            if (!profile) return res.status(404).json({ message: 'Voice profile unavailable.' });
            req.voiceProfile = profile;
            req.voiceConfig = getLine(id.toLowerCase(), profile.number, getConfig());
            next();
        } catch {
            res.status(500).json({ message: 'Voice settings are temporarily unavailable.' });
        }
    });

    function preferences(profile, { line, unavailable }) {
        const callerIds = line?.callerIds ?? [];
        return {
            available: Boolean(line),
            ...(unavailable && { unavailable }),
            ...(line && !callerIds.length && {
                callerIdWarning: "Incoming calls can connect. To place calls, set a valid international caller ID in TELNYX_BROWSER_VOICE.",
            }),
            enabled: Boolean(line && profile.browser_voice_enabled),
            callerIds,
            callerId: callerIds.includes(profile.browser_voice_caller_id)
                ? profile.browser_voice_caller_id : callerIds[0] ?? '',
        };
    }

    router.get('/:profileId', (req, res) => res.json(preferences(req.voiceProfile, req.voiceConfig)));

    router.put('/:profileId', async (req, res) => {
        const { enabled, callerId } = req.body ?? {};
        const { voiceProfile: profile, voiceConfig } = req;
        const { line, unavailable } = voiceConfig;
        if (enabled === true && !line) return res.status(409).json({ message: unavailable });
        if (typeof enabled !== 'boolean'
            || (line?.callerIds.length && !line.callerIds.includes(callerId))) {
            return res.status(400).json({ message: 'Select an authorized caller ID and verify voice setup.' });
        }
        try {
            profile.browser_voice_enabled = enabled;
            profile.browser_voice_caller_id = line?.callerIds.length ? callerId : null;
            await profile.save();
            res.json(preferences(profile, voiceConfig));
        } catch {
            res.status(500).json({ message: 'Voice settings could not be saved.' });
        }
    });

    const limitTokens = rateLimit({
        windowMs: 60_000,
        max: 12,
        keyGenerator: req => req.user.id,
        message: { message: 'Too many voice connection attempts. Wait a minute and try again.' },
    });

    router.post('/:profileId/token', limitTokens, async (req, res) => {
        const { voiceProfile: profile, voiceConfig } = req;
        const { line, unavailable } = voiceConfig;
        if (!line || !profile.browser_voice_enabled) {
            return res.status(409).json({ message: unavailable ?? 'Enable browser voice for this profile first.' });
        }
        try {
            const response = await request(
                `https://api.telnyx.com/v2/telephony_credentials/${line.credentialId}/token`,
                {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${line.apiKey}` },
                    redirect: 'error',
                    signal: AbortSignal.timeout(8000),
                },
            );
            if ([401, 403, 404, 422].includes(response.status)) {
                return res.status(424).json({ message: 'Telnyx rejected voice authentication. Check the server key and telephony credential.' });
            }
            if (!response.ok) throw new Error('Voice token unavailable');
            const token = (await response.text()).trim();
            if (token.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) {
                throw new Error('Invalid voice token');
            }
            res.json({ token, registrationId: line.credentialId });
        } catch {
            res.status(502).json({ message: 'Telnyx voice is temporarily unavailable.' });
        }
    });

    app.use('/api/browser-voice', router);
};
