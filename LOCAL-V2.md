# VoIP V2 local checkout

Start from the repository root on `main`. See [PROJECT_STATUS.md](PROJECT_STATUS.md) for the completed merge and known issues. Use a fresh shell without production environment values. The tracked .env is unsuitable for production. Do not edit it to store real secrets. A new clone needs no historical worktrees or database backups.

## Install and build

From the V2 directory, with Node 22 and a local MongoDB server installed:

```sh
npm ci
npm --prefix frontend ci
npm --prefix frontend run build
node --test test/*.cjs
npm --prefix frontend test
git diff --stat -- frontend/dist
```

The frontend uses Vue 3.5.45 and Vite. Use Node 22.12 or later in the Node 22 series for frontend builds. Express serves the built files from `frontend/dist`.

## Run the local smoke test

On Linux, use Bash, OpenSSL and a local MongoDB server with `mongod` on PATH. MongoDB 8.0.40 was tested. Use free ports 27039 and 3319. Stop if either is occupied. Start a fresh data directory for every run and keep the server bound to loopback. The script below runs in a subshell and stops only the processes it started. It leaves the synthetic database in its own directory.

```bash
(
set -eu
work=$(mktemp -d "$HOME/voip-smoke.XXXXXX")
echo "$work"
mongod --bind_ip 127.0.0.1 --port 27039 --dbpath "$work" --logpath "$work/mongo.log" --fork
mongo_pid=$(cat "$work/mongod.lock")
trap 'kill "$mongo_pid" ${app_pid:-} 2>/dev/null || true' EXIT
export DB=mongodb://127.0.0.1:27039/voip_smoke
export HOST=127.0.0.1 PORT=3319 BASE_URL=http://127.0.0.1:3319/
export HTTPS=false SIGNUPS=on
export COOKIE_KEY="$(openssl rand -hex 32)"
export COOKIE_KEY2="$(openssl rand -hex 32)"
export CREDENTIALS_ENCRYPTION_KEY="$(openssl rand -hex 32)"
node scripts/didforsale-smoke.cjs
node app.js &
app_pid=$!
for attempt in {1..30}; do
  kill -0 "$app_pid"
  if curl --silent --fail "${BASE_URL}api/users/" >/dev/null; then break; fi
  sleep 1
done
kill -0 "$app_pid"
node scripts/local-smoke.cjs
)
```

The local smoke uses `voip_smoke` and synthetic users. The provider smoke creates a separate randomly suffixed database. For manual browser checks, start a separate fresh loopback instance with the same environment pattern and visit `http://127.0.0.1:3319/voip`. The browser application can make real provider requests. Use mocked carrier responses and synthetic profiles. Do not restore data from a production backup for local smoke tests.

## Historical dependency audit

The old VM’s external audit reports contained the package names, dependency paths and advisory URLs. The historical Render log counted 190 findings without listing packages. The baseline below was audited from a fresh resolution of the deployed backend manifest and the deployed frontend's lockfile.

| Audit | Baseline | V2 |
| --- | ---: | ---: |
| Backend | 28 | 0 |
| Frontend, including build and test tooling | 259 | 3 |
| Frontend, production dependencies | | 3 |

At the time, full and production-only frontend audits each reported three moderate entries and zero high or critical entries. All three trace to the Telnyx WebRTC SDK dependency tree and its UUID package. The browser calling paths still use the existing Telnyx and Twilio SDKs.

## Changes affecting existing accounts and hosting

- Email forwarding has been removed. No SMTP or PGP configuration is needed. Use Settings → General for browser SMS alerts. Existing forwarding records are ignored and no migration is required.
- Keep the Telnyx webhook signing public key configured for incoming SMS and delivery updates. For an existing numbered profile, Save signing key updates the local profile without reconfiguring the provider. The API key authenticates outbound requests.

- Existing users need to sign in again. TOTP-enabled accounts receive an access token after the code is verified, and authenticated WebSockets join the account room automatically.
- Legacy hardware-key login and enrollment are disabled. The saved records contain credential IDs without signing public keys, so a verified WebAuthn replacement will require re-enrollment. Accounts with TOTP can sign in with TOTP. Accounts with only a hardware key need a recovery path before rollout.
- Outbound browser uploads accept one JPEG, PNG, or GIF per request, with a 10 MiB limit. The server assigns the filename extension, so an uploaded filename cannot determine how the browser interprets it. JSON requests are capped at 8 MiB and form-encoded requests at 1 MiB.
- Telnyx inbound MMS downloads require a signed webhook for a configured number. Downloads are limited to 5 MiB per file from HTTPS URLs and redirects are blocked. Verify this against actual Telnyx media delivery before rollout.
- For a future deployment, set Render to Node 22, use `npm ci` for the backend and `npm start` to launch. Set `NODE_ENV=production`, `HTTPS=true`, and `BASE_URL` to the deployed HTTPS URL. Preserve the existing database encryption key and configure each Telnyx profile's public signing key.
- See [current test results](PROJECT_STATUS.md) for the distinction between owner reports and local verification. Verify Render’s actual running revision independently.

## DIDForSale SMS, delivery reports and image MMS

After an approved deployment, check that HTTPS is enabled and BASE_URL is the public app origin. Keep the existing encryption key. Profile Settings displays the forwarding URL. A working DIDForSale profile needs no new credentials if the existing key and access token also allow the [SMS Detail API](https://api.didforsale.com/documentation/sms_detail.yml).

1. For a new profile only, obtain credentials through Tools/Settings → API Control, create a separate empty app profile and select DIDForSale. Enter both credentials, use Get Number, select the messaging-enabled North American number and save. Leave credentials blank for renames. Disconnect clears the local link and credentials and retains history.
2. In the [DIDForSale SMS portal](https://docs.didforsale.com/didforsale-portal/phone-numbers/sms), record prior forwarding, select the DID under Phone Numbers → SMS, then Update SMS Forwarding → Apply → HTTP URL. Confirm the exact HTTPS address shown by the app, `https://<app-host>/api/setting/receive-sms/didforsale`. This replaces the previous forwarding destination. Leave voice routing and voice status events alone.
3. The app requests receipts for new outgoing messages via [SingleSend](https://api.didforsale.com/documentation/send_sms.yml) using `https://<app-host>/api/setting/sms-status/didforsale`. No second portal webhook is needed. Submitted means acceptance. Check the portal before retrying uncertain submissions. Delivery updates require a corresponding final status in the carrier detail response.
4. Confirm MMS service for the DID and that the carrier can retrieve the app's HTTPS upload URLs. Use up to five JPEG, PNG or GIF images. Local limits are 10 MiB per upload and 5 MiB per incoming image. Carrier limits may be lower. As with Telnyx, uploads are served by public random URLs on the app filesystem. Ephemeral storage can lose images during restarts or redeployments.
5. Both callbacks expect JSON POST. Since no public signature scheme was found, a callback only triggers authenticated server-side verification of its specific reference. Only carrier-confirmed fields are used. The [forwarding guide](https://docs.didforsale.com/voice-and-sms-apis/sms/sms-forwarding/sms-forwarding-to-a-webhook) documents the SMS shape. Confirm support for inbound detail lookup, reference matching and media_urls in the authenticated detail response. Only HTTPS didforsale.com hosts are accepted for incoming files. A URL appearing only in an unsigned webhook is ignored. Image-only messages without verified media cannot be stored. Confirm provider response codes under Reporting → SMS without sharing any message data. HTTP 400 indicates invalid input, 403 a mismatch, 422 unsupported content and 503 verification, media or persistence failure. A delayed final status can exceed the short retry window. No background polling.

For isolated testing use the lockfile installs and fresh loopback MongoDB setup above. Run `node --test test/*.cjs`, `npm --prefix frontend test`, `node scripts/didforsale-smoke.cjs` and the normal local smoke. The DIDForSale script uses a random database suffix, synthetic credentials and mocked carriers. Live carrier tests require separate approval.
