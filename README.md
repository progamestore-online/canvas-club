# Canvas Club

A small ProGameStore painting game. Start with the daily prompt or draw freely
with gouache, watercolor, ink or chalk. Undo, redo, save a PNG, or publish to
the shared ProGameStore Community feed. Drafts stay on the current device.

## Development

```sh
npm ci
npm test
npm run build
npm run dev
```

The loopback preview allows local guest publishing and does not write to the
public feed. In production, the Worker verifies PGS sign-in before creating
an artwork. It saves the artwork in its Durable Object, then indexes it in
Community with the same artwork ID. A Durable Object alarm retries interrupted feed delivery automatically.

## Production

The PGS release builds to `web/dist`, then deploys `procanvas-club`. Its
`COMMUNITY_PUBLISHER_TOKEN` Worker secret must match the Canvas Club entry
in the platform Community writer configuration. This is a game-scoped feed
credential, separate from deployment authority.
