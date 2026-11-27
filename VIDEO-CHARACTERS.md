# Making video characters

Video characters are **built into the app**. Users only pick one in **Settings → Character**; they can't upload their own. To add a character, put its clips in a folder and run:

```bash
npm run add-character -- "<folder with clips>" "<Name>"
```

The tool removes the background, converts every clip to transparent video, and saves the character in `assets/videos/<id>/`. Rebuild the installer afterwards with `npm run dist`.

## The clips

Name each file after what it shows. Any common format works (MP4, MOV, WebM).

| File | What happens | Needed? |
|---|---|---|
| `entry` | walks in from the **left** and stops, facing the camera | yes |
| `idle` | stands and waits, looping (first and last frame should match) | yes |
| `success` | happy exit: leaves to the **right** | yes |
| `sad` | disappointed exit: leaves to the **left**, slowly, head down | yes |
| `drink` | drinks water (played after YES on the water reminder) | optional |
| `stretch` | stretches (looped during the stretch reminder) | optional |
| `eyes` | rests the eyes or looks far away (looped during the eye break) | optional |
| `click` | a short reaction when clicked | optional |

## Rules for every clip

- **Background:** a plain, flat **green** background (#00FF00), with no floor and no shadows. Blue or another solid colour also works.
- **Camera:** completely still, with no zoom or pan.
- **Framing:**
  - the character's full body is always visible
  - it's the same size and stands on the same spot in every clip
  - it stands roughly in the middle of the frame while waiting
- **Length:** 16:9, 3–6 seconds each.
- **Clean frame:** no text, captions or watermarks.

## How to generate them (free)

Use **Wan2.2 image-to-video**, the open-source model. Commercial tools such as Kling and Veo often refuse well-known cartoon characters, but Wan doesn't. Free options:
- The **Wan2.2 Hugging Face Space** (free daily GPU quota with a free Hugging Face account).
- **ComfyUI** with a quantized Wan2.2 model, run locally on an NVIDIA GPU.

For each character:
1. Get **one clean, full-body image** on a plain background.
2. Generate each clip with **that image as the start frame** and the matching prompt below.
3. Put the clips in one folder named after the character, then run the `add-character` command above on it.

Prompt template (fill in `{who}`):

- **entry:** `{who} walks in from the left edge of the frame carrying a small water bottle, stops in the centre and faces the camera with a friendly smile. Plain flat green background, static camera, full body visible.`
- **idle:** `{who} stands in the centre facing the camera holding a small water bottle, breathing naturally, small friendly movements, blinks. Seamless loop. Plain flat green background, static camera, full body visible.`
- **drink:** `{who} raises the water bottle and takes a few happy sips, then lowers it and smiles. Plain flat green background, static camera, full body visible.`
- **success:** `{who} cheers happily, then turns and runs out of the frame to the right. Plain flat green background, static camera.`
- **sad:** `{who} looks disappointed, shoulders drop, then turns and walks slowly out of the frame to the left with head down. Plain flat green background, static camera.`

What to use for `{who}`:

- **Tom:** `Tom, the grey and white cartoon cat, classic 2D cartoon style, walking upright`
- **Pikachu:** `Pikachu, the small yellow cartoon creature, bouncy and cheerful`. For Pikachu, replace "walks" with "hops", and say "holding a tiny water bottle in both paws".
- **Anime man:** `a young anime-style man with short dark hair, casual hoodie and jeans, clean anime art style`
- **Anime woman:** `a young anime-style woman with long hair, casual outfit, clean anime art style`

Tom and Pikachu are copyrighted characters. Keep these personal and don't share them publicly.
