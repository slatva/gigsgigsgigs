# GigsGigsGigs

A home-screen web app that lists the Facebook events you're going to or interested in.

- The app reads your personal Facebook "upcoming events" calendar feed. You paste its address in Settings, and it is stored only on your phone. It is never in this repository.
- A small Cloudflare Worker (`worker/worker.js`) fetches the feed for the app, because browsers can't read it from Facebook directly. It accepts only Facebook calendar addresses and only requests from this app's address, and it stores and logs nothing.
- Built with the Tape design system (`tape/`) and React with htm (`vendor/`).
