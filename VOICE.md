# Telnyx browser calling

VoIP's Phone panel uses the Telnyx JavaScript WebRTC SDK for direct signaling and audio. The server issues Telnyx login tokens for explicitly configured profiles. Outbound calls use the credential connection's Outbound Voice Profile. For inbound PSTN calls, the setup below routes the DID to the WebRTC credential's SIP URI through a Telnyx-hosted TeXML Bin. It requires no VoIP voice webhook or media service.

## Configure each Telnyx account

1. In [Mission Control](https://portal.telnyx.com/), open **Voice Suite → SIP Trunking**. Create or select a **Credentials** SIP connection and record its **Connection ID**. Create or select an **Outbound Voice Profile**, attach it on the connection's **Outbound** tab, and configure destinations, limits and caller-ID rules appropriate for the test. Confirm that the intended outbound number belongs to the account or is verified with Telnyx. [SIP trunk setup](https://support.telnyx.com/en/articles/8096455-how-to-configure-a-sip-trunk) and [SIP connection options](https://support-v2.telnyx.com/en/articles/4404448-sip-connection-inbound-outbound-settings).
2. Use the account's V2 API key to create a dedicated telephony credential with `POST /v2/telephony_credentials`. In the request body, set `connection_id` to the Connection ID from step 1 and give the credential a recognizable name. From the response, record `data.id` (the telephony credential UUID) and `data.sip_username` (typically starts with `gencred`). The former goes in VoIP's server configuration and the latter is the inbound SIP target. The VoIP browser settings require neither SIP password nor token input. [Create a telephony credential](https://developers.telnyx.com/docs/voice/webrtc/auth/telephony-credentials).
3. For inbound calling, enable **Receive SIP URI calls** under the connection's **Authentication and routing** settings. Start with **Only from my SIP Connections** and verify that the same-account TeXML application reaches the credential under that restriction. In **Programmable Voice → TeXML Bin**, create the XML below, replacing `GENCRED_USERNAME` with the generated SIP username. Create or select a TeXML application within the same account and choose the Bin script for incoming calls. Assign a test DID's **voice connection** to that TeXML application. Leave its messaging profile and SMS webhooks as configured. [SIP URI calling](https://support-v2.telnyx.com/en/articles/2925713-sip-uri-calling) and [TeXML Bin setup](https://developers.telnyx.com/docs/voice/programmable-voice/texml-bin-quickstart).
4. Confirm the browser can register with **Settings → Voice → Connect** before testing calls. The Phone panel's **Connected** status verifies SDK registration. Test both directions separately. Telnyx's SDK docs distinguish the connection username from the child telephony credential's SIP identity. Telnyx support also describes limits on direct inbound calls to on-demand credentials. Inbound DID delivery using the TeXML bridge is an acceptance test for each account. If it fails, verify the target username, registered credential, the TeXML application and DID assignment, then ask Telnyx support to confirm child-credential URI routing and the internal SIP URI policy for that account. [WebRTC SDK registration and routing](https://developers.telnyx.com/docs/voice/webrtc/sdk-commonalities) and [Telnyx credential guidance](https://support-v2.telnyx.com/en/articles/7029684-telephony-credentials-types).

```xml
<Response>
  <Dial>
    <Sip>sip:GENCRED_USERNAME@sip.telnyx.com</Sip>
  </Dial>
</Response>
```

For Linphone, use a dedicated SIP identity and test it separately first. Telnyx documents last-registration behavior when a browser token and SIP client share an underlying telephony credential. If both should ring, use a second SIP target in the TeXML dial plan and verify the actual ring and cancellation behavior on both devices. Telnyx's **Simultaneous Ring** setting also exists for credential-based connections, with support depending on the specific registration arrangement. Each call leg is subject to your Telnyx pricing. [Registration behavior](https://developers.telnyx.com/docs/voice/webrtc/sdk-commonalities), [TeXML multiple SIP targets](https://developers.telnyx.com/docs/voice/programmable-voice/texml-bin-quickstart) and [simultaneous ring](https://telnyx.com/release-notes/simultaneous-ring-sip-trunking-calls).

## Configure VoIP

Set **TELNYX_BROWSER_VOICE** in the server's secret environment. The JSON keys are the 24-character MongoDB IDs of the existing VoIP Telnyx profiles. Read each ID from the matching profile document or the authenticated `profile/getdata` response. Use the Telnyx telephony credential ID and V2 API key from the account that owns that profile's voice resources. Repeat the entry for each VoIP profile or Telnyx account.

```json
{
  "000000000000000000000001": {
    "credentialId": "00000000-0000-0000-0000-000000000001",
    "apiKey": "<server-only V2 API key>",
    "callerIds": ["+12025550101", "+12025550102"]
  }
}
```

`callerIds` is optional and defaults to the VoIP profile's E.164 phone number. List only numbers the corresponding Telnyx voice account is authorized to present. The app limits the UI to this list. An unusable or missing caller ID leaves outbound dialing disabled while browser registration remains available. Use Telnyx connection and Outbound Voice Profile controls to enforce carrier-side destination and identity policy because an issued browser token can authenticate independently of the VoIP UI.

Restart the app after changing its environment. In VoIP, select the matching profile, then use **Settings → Voice** to enable voice, choose the default caller ID, save and connect. Use **Phone** to make or manage calls and **Disconnect** to stop registration. The credentials are managed server-side. The application only stores the enable flag and default caller ID in MongoDB. The V2 key stays in the server's secret environment. Existing `CREDENTIALS_ENCRYPTION_KEY` settings still apply to existing VoIP credentials. Telnyx login tokens live in browser memory and nominally last 24 hours. VoIP refreshes idle registration before expiry and defers token renewal during calls. A copied token may be usable until expiry or provider-side credential revocation.

## Deployment and browser behavior

Use an approved isolated Render test service or a local loopback instance with a disposable database. Build with Node 22.12+ in the Node 22 series. Run `npm ci`, `npm --prefix frontend ci`, `npm --prefix frontend run unit`, `node --test test/browser-voice.test.cjs`, and `npm --prefix frontend run build`. The built frontend is checked in. Render can use `npm ci` and `npm start` on the verified test branch commit. Keep `NODE_ENV=production`, `HTTPS=true`, the HTTPS `BASE_URL` and the other settings covered in [LOCAL-V2.md](LOCAL-V2.md). Record the running SHA and validate startup after any approved deployment.

Use a secure context (HTTPS or loopback), a browser with WebRTC, microphone permissions and Web Locks, and outbound network access to Telnyx signaling and media. Web Locks prevent duplicate registration for the same credential in tabs of the same browser profile and origin. Separate browsers, profiles and devices can still register independently. Microphone access is requested on Call or Answer. Click Connect or Phone to unlock ringtone playback and use **Play call audio** if the browser blocks call playback. Background suspension, script blockers, restrictive networks and browser or OS audio policy can prevent ringing, reconnecting or hearing media. Closing the tab or signing out ends browser registration. Current Chromium is the local browser test target. Firefox, Safari and mobile device behavior need acceptance testing. [Telnyx network requirements](https://developers.telnyx.com/docs/development/webrtc/js-sdk/how-to/configure-network-firewall).

## Manual acceptance

| Check | Expected behavior |
| --- | --- |
| Save settings, reload | Enabled and default caller ID persist for the selected profile. Disabled voice does not register. |
| Connect and disconnect | Valid credentials show Connected. An invalid test credential shows a readable error and messaging still loads. |
| Outbound call | Paste an international number, place a call, verify presented caller ID and two-way audio, then hang up from each side on separate calls. If more than one caller ID is authorized, repeat with a different selection. |
| Inbound call | Dial the test DID. The caller number appears anywhere in the dashboard and the ringtone differs from the SMS alert. Verify answer, decline, remote hang-up and time display. |
| Call controls | Verify mute and unmute with the remote party, send DTMF to a test menu, and hold and resume the call. |
| Navigation and tabs | Close Phone during a call and reopen it from Messages. Verify the call and controls persist. Connect the same credential in a second tab and verify only one registration and one incoming alert. |
| Connectivity | Briefly interrupt the network. Verify Reconnecting and eventual registration recovery, or a clear failure with manual Connect available. Active call survival depends on the interruption. |
| Privacy and teardown | Deny microphone access and verify the error. Allow it again and verify that the mic indicator disappears after hang-up. Sign out and verify all tabs on the same origin release the voice session. |
| Messaging regression | With voice enabled and disabled, verify inbound and outbound SMS/MMS, then use a new inbound message to verify the SMS chime and unread badge. Compare with the voice ringtone. |

If there is no inbound ring, check the DID's voice assignment and the TeXML target before checking browser audio. If there is signaling but no audio, check permissions and WebRTC connectivity to Telnyx. If outgoing caller ID is unexpected, check the authorized number, connection override and Outbound Voice Profile. If the browser claims that another tab is connected, disconnect that tab or close it and try again.
