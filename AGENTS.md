# VoIP V2 repository instructions

## Resume on a new machine

The owner’s fork is `1086382/VoIP`. The completed application is on `main`.
A normal clone names that GitHub remote `origin`. Older logs use `fork` for
the same destination and refer to paths on a retired VM. Verify the remote
before doing any remote work. No prior worktree or external task file is required.

1. Read applicable AGENTS.md files, [PROJECT_STATUS.md](PROJECT_STATUS.md) in full, [LOCAL-V2.md](LOCAL-V2.md) and the current task brief, if provided. The newest handoff supersedes older plans and branch instructions.
2. Check branch, clean or dirty status, HEAD, relevant history and upstream. Reconcile differences before edits. Preserve user files and unrelated work. Verify the actual deployed SHA separately when troubleshooting a hosted instance.
3. Preserve stable main. Use a dedicated branch from the verified current main for new repairs or features unless instructed otherwise. Compare historical revisions in isolated worktrees. Limit changes to the approved scope. Edit original source and rebuild tracked Vite assets. Keep unrelated reports and dependency changes out of commits.
4. For meaningful development, record decisions, discoveries, branch, tests, outstanding issues and next steps in PROJECT_STATUS.md. Separate owner reports, local evidence, live observations and hypotheses. Commit the handoff with the associated work. Make it usable without chat history.

## Safety and credentials

- Obtain explicit authorization for each push and deployment, and before merging into main, rolling back, changing production or performing destructive Git operations. Prior approvals and historical commands do not authorize future actions.
- Use Node 22, lockfile installs and synthetic records in a fresh loopback-only MongoDB instance. Never delete, reset, overwrite or restore onto an existing database. Never bind a test service publicly, open firewall ports, set up tunnels or capture live webhook contents for troubleshooting.
- Keep provider credentials, session secrets, connection values, private messages, contact data, media URLs and raw requests out of Git, logs, reports, command arguments and transcripts. Keep local secrets outside the checkout in a secret store or owner-only mode-0600 file. Never put real values into tracked .env or Codex configuration. Do not weaken authentication or alter sandbox and approval settings.
- Live carrier tests require separate authorization. Do not send messages, place calls, change routing, buy or release resources, or incur charges without approval. Keep the owner's DIDForSale MMS investigation separate unless they reopen it.
- For a Telnyx audit, leave app source, Render and live settings unchanged. Start with local MCP stdio fixtures. Generic execution, arbitrary requests, public listeners, tunnels and webhook capture stay disabled. Enforce the tool allowlist in both launcher and server. Allow only fixed, approved profile and messaging-number GET routes. Verify scope, credentials and restrictions before any live query. A bearer key may allow writes. Never probe live write denial. Exclude raw webhook deliveries, individual detail records, private messages, contacts and unrelated data. Project results to safe fields before returning or logging. The previous VM's MCP tools and scope files are external to this repository.

## Verification and deployment

Follow LOCAL-V2.md for both npm installs, Vite build, backend and frontend tests and isolated smoke checks. Test both providers when touching shared messaging paths. Keep Telnyx raw-body Ed25519 verification and DIDForSale authenticated message checks intact.

Before a separately approved deployment, confirm fork, branch and exact commit. Record the current live SHA as the rollback target. Verify tests and the build. Preserve the database connection, existing encryption key, session secrets and signing configuration. The recorded Render setup uses Node 22, npm ci, npm start, production HTTPS and a public HTTPS BASE_URL. Verify the deployed SHA, startup and approved behavior afterward. A GitHub branch or successful local test does not establish the running revision.
