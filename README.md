# Quick replies for Paseo

Answer your [Paseo](https://paseo.sh) agents with one tap. When an agent finishes its turn, it suggests the one to three
replies you are most likely to send next, and they wait for you above the composer.

<p>
  <img src="docs/images/recommended.png" width="32%" alt="The agent recommends something: the first pill above the composer says as recommended">
  <img src="docs/images/questions.png" width="32%" alt="The agent asks two numbered questions: one pill answers both, 1a 2a">
  <img src="docs/images/more.png" width="32%" alt="Replies that do not fit the row are listed behind a More pill at its end">
</p>

The pictures show invented chats in a simplified Paseo window.

- **In your words:** the replies come in your language, worded the way you asked for the same thing before.
- **One tap for a whole answer:** if the agent recommended something, the first reply accepts it. If it asked numbered
  questions, one reply answers all of them, like `1a 2a`.
- **Only what moves things on:** go ahead, continue, is everything done, commit and push, merge and clean up, each only
  where it fits. No "thanks", which would start a turn that changes nothing.
- **On every device:** every app connected to your daemon shows the pills, your phone included.
- **No extra model call:** the agent writes its suggestions at the end of its own message.

## Install

```sh
paseo plugin add git:evrenverse/paseo-quick-replies
```

You need a Paseo daemon 0.21.0 or newer with plugins switched on; Paseo ships with them off:

```sh
paseo daemon config set pluginsEnabled true
```

The pills appear with each agent's next completed turn.

To install a release instead of `main`, add its tag, for example `--ref v0.2.0`. The
[releases](https://github.com/evrenverse/paseo-quick-replies/releases) list every version. A plain `update` offers
`main` again, so name the release there too.

## Update and remove

```sh
paseo plugin update quick-replies                # review and apply what is on main
paseo plugin update quick-replies --ref v0.2.0   # switch to a release
paseo plugin remove quick-replies
```

## Use

- Tap a pill to send it as your message. If the agent has started a new turn meanwhile, the reply joins that turn
  instead of stopping it.
- Replies that don't fit the row move behind a **More** pill at its end.
- Typing your own message works as always. The pills go away when the next turn starts.
- An agent that only other agents have written to suggests nothing, and a stopped or failed turn shows no pills.

## Limits

- Tested with Claude. Other providers are untested; one that cannot join a running turn stops it instead.
- A pill shows about 20 characters and cuts the rest; a tap sends all of it. Replies longer than 40 characters or with a
  line break are dropped, so a pill never hides more than a few words.
- Providers that ignore appended system prompts never get the instruction, so their agents show no pills.
- After a plugin or daemon restart, the pills come back with each agent's next completed turn.
- The agent writes its suggestions as a hidden line, `<!-- replies: ["…", "…"] -->`. The app hides it, as it hides every
  HTML comment. Plain-text output such as `paseo logs` shows it, and so do phone push previews of short messages, as
  `!-- replies: … --`: Paseo builds them without stripping comments, and no plugin hook reaches notifications.
- On phones the plugin measures the row against the window's width, not the row's visible part, so a pill can end up
  past the edge.
- A failed send removes the pills and logs an error. Type the reply yourself.

## What it does on your machine

Paseo runs plugins unsandboxed, so here is everything this one touches:

- It appends one paragraph to the system prompt of every agent that has a workspace and is not a background agent
  (`INSTRUCTION` in `server/replies.ts`, about 1,700 characters, roughly 400 tokens). It asks the agent to end each turn
  with the hidden line. History views and Paseo's own helpers without a workspace (titles, branch names, commit
  messages) stay untouched.
- Installing, removing or updating the plugin changes that paragraph. Paseo then reopens each idle session right before
  its next message, which restarts the provider session and misses the prompt cache once; a running turn is never
  interrupted.
- When a turn completes, it reads that turn's messages to find the line. When an app connects, it asks Paseo for its
  list of agents.
- A tap sends the reply to that agent as your message. The plugin sends nothing on its own.
- It keeps the latest replies per agent in the daemon's memory and writes no files.
- It makes no network requests.

## Development

```sh
npm ci
npm test
npm run typecheck
paseo plugin install "$PWD"        # load this checkout
paseo plugin reload quick-replies  # pick up changes
```

Tests run TypeScript directly with `node --test`, so they need Node 22.18 or newer.

## License

[MIT](LICENSE). This plugin is not affiliated with Paseo.
