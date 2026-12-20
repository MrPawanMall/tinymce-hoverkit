# HoverKit for TinyMCE

Page-building tools for the free [TinyMCE 6](https://github.com/tinymce/tinymce) editor. Point at a heading, image, icon, card or table and its options appear right there. Drag anything into any column.

**[Live demo and documentation](https://mrpawanmall.github.io/tinymce-hoverkit/)**

![Options of a card, a heading and a row in the editor](assets/screenshot-hover.png)

No API key, no build step. TinyMCE 6.8.6 is included.

## What you can do

| Point at | Options |
|---|---|
| Heading or text | Change to H1–H6 or normal text, move up or down, duplicate, delete |
| Link or button | Change text and address, open in a new tab, remove the link |
| Image | Left, center, right, full width, size, replace, separate picture for phones, link |
| Icon | Search 1,500+ Boxicons, set color and size with a live preview |
| Card or column | Width, order, new column, new row, move or copy into any column |
| Section or row | Move up or down, move or copy, duplicate, delete |
| Table | Add or delete rows and columns, copy a row or the table, cell and table style |
| Selected text | Floating bar: font, size, bold, italic, underline, strikethrough, colors |

Images can be dragged beside text, between blocks, into cards and table cells, or onto another picture to swap the two. Drag other parts by their ✥ label; hold <kbd>Ctrl</kbd> to copy. Undo works for everything.

| Change an icon | Move a card |
|---|---|
| ![Icon window with search, colors and size](assets/screenshot-icon.png) | ![A card being moved, with a line that shows the new place](assets/screenshot-move.png) |

## Quick start

```bash
git clone https://github.com/MrPawanMall/tinymce-hoverkit.git
```

Copy the `src` and `vendor` folders next to each other into your website, for example into `/hoverkit`:

```html
<textarea id="editor" name="content"></textarea>

<script src="/hoverkit/vendor/tinymce/tinymce.min.js"></script>
<script src="/hoverkit/src/hoverkit.js"></script>
<script>
HoverKit.init('#editor', {
    uploadUrl: '/upload-image',                              // answers {"url": "…"}
    contentCss: ['/css/bootstrap.min.css', '/css/site.css']  // the styles of your website
});
</script>
```

On the published page, load Bootstrap, your icons and `hoverkit-content.css`:

```html
<link rel="stylesheet" href="/hoverkit/src/hoverkit-content.css">
<div class="hoverkit-content"> … saved HTML … </div>
<script src="/hoverkit/src/hoverkit-page.js"></script> <!-- only for "Mobile image" -->
```

Already have a TinyMCE setup? Use HoverKit as a plugin:

```js
tinymce.init({
    selector: '#editor',
    plugins: 'hoverkit image link lists table quickbars',
    toolbar: 'hkleft hkcenter hkright hkfull hkcolumns | bold italic',
    valid_elements: '*[*]',
    hoverkit: { uploadUrl: '/upload-image' }
});
```

All options are in the [documentation](https://mrpawanmall.github.io/tinymce-hoverkit/#options).

## Before you use it on a real site

- **Set up image uploads.** Without `uploadUrl` or `upload`, images are stored inside the HTML. [`examples/upload.php`](examples/upload.php) is a starting point.
- **Clean the HTML on your server** if people you do not fully trust can save pages. The editor keeps all tags and attributes on purpose.
- **Bootstrap 5 grid:** rows and columns use `row` and `col-md-*`.
- The hover tools need a mouse or trackpad. The menus are in English.

## Tests

```bash
npm install
npx playwright install chromium
npm test
```

The tests use a real browser for every option and drag. They run in Chromium with TinyMCE 6.8.6; other versions are not tested.

## Using Claude Code?

The [HoverKit skill](https://github.com/MrPawanMall/claude-tinymce-hoverkit-skill) lets Claude add this editor to your project.

## License

[MIT](LICENSE) © [Pawan Mall](https://www.pawanmall.in). Included and optional software: [THIRD-PARTY.md](THIRD-PARTY.md).

HoverKit is an independent project, not made or endorsed by Tiny Technologies. TinyMCE is a trademark of Tiny Technologies.
