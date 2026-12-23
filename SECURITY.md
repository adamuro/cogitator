# Security

## Reporting a vulnerability

Please email contact@cogitator.pro, with "Security" in the subject, instead of opening a public issue. Say what the problem is, how to reproduce it, and what someone could do with it. It's a one-person hobby project, so a reply can take a few days, and there's no bounty, but you'll hear back, and you'll be credited in the fix if you'd like.

## What's covered

The site at [www.cogitator.pro](https://www.cogitator.pro) and the `main` branch of this repository, in particular:

- signing in with Google or Discord, and the sessions of accounts
- the fights and units that players save to their account
- the server routes in `src/app/api`, such as the one that fetches lists from Yellowscribe
- the service worker in `public/sw.js`

## What isn't

- A rule that the app reads wrong. Please [open an issue](https://github.com/adamuro/cogitator/issues/new?template=1-rule.yml) for that.
- Anything that needs a lot of traffic to the site, such as load or denial-of-service tests. Please don't run them.
- Reports of automated scanners that don't show a way to do harm.
