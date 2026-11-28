# Hanami

A small, private trip planner in a soft, misty watercolour style, with a light **Mist** theme and a dusky **Moonlit** one (Settings, then Theme). It is laid out for a desktop browser and works on phones too. This repo holds only the page and its code. The plan itself lives in a separate private repo and is unlocked on each device with a GitHub key, so this public site shows nothing until a key is entered.

## Opening it on a phone

1. Open the site link.
2. Paste your key. The key is a fine-grained GitHub token with **Contents: read and write** on the private data repo only.
3. Pick who you are.
4. Add it to the home screen: in Safari, tap **Share**, then **Add to Home Screen**. In Chrome, open the **⋮** menu and choose **Add to Home screen**.

To remove the key from a phone or computer, open **Settings** (the gear), then **Forget key on this device**.

## Making a key

On github.com, go to **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**:

- **Repository access:** Only select repositories, then pick the data repo
- **Permissions:** Repository permissions, then **Contents: Read and write**
- **Expiration:** a date after the trip

## Running it locally

From the folder that holds both `site/` and `data/`:

```
python -m http.server 8765 --bind 127.0.0.1
```

Keep `--bind 127.0.0.1`: without it the server is reachable from your whole Wi-Fi network, trip file included. Open `http://localhost:8765/site/`. On localhost the page reads `../data/trip.json` and keeps edits in the browser only.

## Tests and checking the trip file

```
node --test
node tools/check-trip.js path/to/trip.json
```
