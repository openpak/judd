# Judd

OpenPak's multiplayer match results server for the Wii U.

| | |
| --- | --- |
| Network | Wii U |
| Role | Receives match results a title uploads over BOSS; Splatoon 1 Splatfest results today |
| Depends on | MongoDB |
| Image | `ghcr.io/openpak/judd` |
| Based on | [Pretendo `Judd`](https://github.com/PretendoNetwork/Judd) (ISC) |
| Licence | ISC |

Judd is named after the cat who judges matches in Splatoon. A title is one entry in
`src/titles/`, keyed by its title code (`wup-agmj` is Splatoon, EUR/USA/JPN share it).

## Run

Use Node.js 20.19 or newer for Mongoose 9. Install the locked dependencies with `npm ci` and run `npm test` before starting the server.

```sh
cp example.env .env
npm ci
npm start
```

Settings are environment variables: `JUDD_HTTP_PORT` and `JUDD_MONGO_CONNECTION_STRING`
(`config.json` still works as a fallback).

## Docs

- [Protocol](docs/protocol.md)
- [Deploy](docs/deploy.md)
- [Provenance](docs/provenance.md)

## Licence

ISC. Written by the Pretendo Network contributors; OpenPak keeps their licence and credit.
See [LICENSE](LICENSE).
