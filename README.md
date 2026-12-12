# Quick replies for Paseo

One-click replies above the composer of every [Paseo](https://paseo.sh) agent. When an agent finishes its turn, it
suggests the two to four replies you are most likely to send next. You tap one and Paseo sends it as your message.

## Install

```sh
paseo plugin add git:evrenverse/paseo-quick-replies
```

You need a Paseo daemon 0.17.4 or newer. The plugin runs on the daemon, and every app connected to that daemon shows
the pills, your phone included.

To stay on a release instead of `main`, add its tag, for example `--ref v0.1.0`. The
[releases](https://github.com/evrenverse/paseo-quick-replies/releases) list every version.

## Update and remove

```sh
paseo plugin update quick-replies                # review and apply an update
paseo plugin update quick-replies --ref v0.1.0   # switch to a release
paseo plugin remove quick-replies
```

## How it works

1. When an agent opens, the plugin appends one instruction to its system prompt: end each turn with a hidden line
   `<!-- replies: ["…", "…"] -->`. The app hides HTML comments, so you don't see the line in the chat; plain-text
   output such as `paseo logs` shows it.
2. After a completed turn, the plugin reads that line and shows the replies as pills above the composer. Replies
   that don't fit the row move into a **More** menu at its end. The plugin drops replies longer than 40 characters
   or with a line break, so a pill hides at most a few words of what it sends.
3. A tap sends the reply. If the agent has started a new turn meanwhile, the reply joins that turn instead of
   stopping it.

The agent writes the replies in your language, from its last message and the conversation. The instruction lists
common requests (go ahead, continue, what is left, commit and push, merge and clean up, explain it simpler) that
the agent offers where they fit. If the agent recommended something, the first reply accepts it; if it asked
numbered questions, one reply answers all of them, like `1a 2a`. Messages from other agents get no replies.

The plugin makes no network requests of its own. It keeps the latest replies per agent in memory on the daemon.

## What it costs

Each agent that opens with the plugin installed carries one extra paragraph in its system prompt and writes one
short line per turn. Background agents, history views and Paseo's own helpers without a workspace (titles, branch
names, commit messages) stay untouched.

Installing, removing or updating the plugin changes that paragraph. Paseo then reopens each idle session right
before its next message, which restarts the provider session and misses the prompt cache once; a running turn is
never interrupted. On Paseo 0.17.x every plugin reload does this, even when the paragraph stays the same.

## Known limits

- Phone push previews show the line as `!-- replies: … --` for short messages. Paseo builds the preview without
  stripping HTML comments, and no plugin hook reaches notifications.
- Pills appear with each agent's next completed turn: after the install, and again after a plugin or daemon
  restart.
- Tested with Claude. Other providers are untested; one that cannot join a running turn stops it instead.
- On phones the plugin estimates the row width from the window instead of measuring it, so a pill can end up past
  the edge.
- A failed send removes the pills and logs an error. Type the reply yourself.

## Development

```sh
npm install
npm test
npm run typecheck
paseo plugin install "$PWD"        # load this checkout
paseo plugin reload quick-replies  # pick up changes
```

## License

[MIT](LICENSE)
