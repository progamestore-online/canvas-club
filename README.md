# Canvas Club

An abstract painting studio on ProGameStore. Paint with 14 textured mark styles including
Van Gogh swirls, palette knife impasto, watercolor blooms, mosaic, gold
ornament, sumi-e ink, linocut, charcoal, stained glass, pastel chalk and
action splatter. Arrange marks freely or use mirrored, quad-mirror, radial
and kaleidoscope symmetry. Generate a
study in the current style and develop it with your own marks.

Drafts stay on the current device. Export a PNG or publish to the Canvas Club
gallery and the shared ProGameStore Community feed. The gallery subscribes to
drawing posts only.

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
