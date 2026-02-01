# Icon Generation

The extension requires icons in three sizes: 16x16, 48x48, and 128x128 pixels.

## Quick Icon Setup

Since ImageMagick is not installed, you have a few options:

### Option 1: Use Online Converter

1. Open the `icon.svg` file
2. Go to https://www.aconvert.com/image/svg-to-png/
3. Upload `icon.svg`
4. Generate these sizes:
   - 16x16 → Save as `icon16.png`
   - 48x48 → Save as `icon48.png`
   - 128x128 → Save as `icon128.png`
5. Place all three in the `icons/` folder

### Option 2: Use Preview (Mac)

1. Open `icon.svg` in Preview
2. File → Export → Choose PNG format
3. Adjust size and save for each required dimension

### Option 3: Install ImageMagick and Convert

```bash
brew install imagemagick
cd /Users/Jayden/rmpextension/icons
convert icon.svg -resize 16x16 icon16.png
convert icon.svg -resize 48x48 icon48.png
convert icon.svg -resize 128x128 icon128.png
```

### Option 4: Skip for Now

The extension will work without custom icons - Chrome will use a default placeholder. You can add icons later!

## For Now: Simple Placeholder

I've created a simple colored square as a temporary icon. You can replace this with a proper icon design later.
