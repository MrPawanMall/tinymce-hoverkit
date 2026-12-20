/*!
 * HoverKit for TinyMCE 1.0.0
 * Visual page-building tools for the TinyMCE 6 editor.
 * https://github.com/MrPawanMall/tinymce-hoverkit
 * (c) 2026 Pawan Mall. MIT License.
 *
 * Two ways to use it:
 *   HoverKit.init('#editor', { uploadUrl: '/upload' })        a complete editor, ready to use
 *   tinymce.init({ plugins: 'hoverkit', hoverkit: { … } })    as a plugin in your own setup
 *
 * Everything is drawn above the editor, never inside the content, so nothing extra is saved.
 */
(function () {
    'use strict';

    var SCRIPT = document.currentScript ? document.currentScript.src : '';
    var BASE = SCRIPT.replace(/[^\/]*$/, '');
    var CDN = 'https://cdn.jsdelivr.net/npm/';
    var IMAGE_TYPES = /^image\/(jpeg|png|gif|webp|avif)$/;

    /** Options of the "hoverkit" setting. Each one can be changed per editor. */
    var DEFAULTS = {
        upload: null,          // function (file) → Promise with the URL of the stored image
        uploadUrl: '',         // or: address that takes a POST with "file" and answers { "url": "…" }
        uploadFields: null,    // extra form fields for uploadUrl, for example a CSRF token (object or function)
        uploadHeaders: null,   // extra request headers for uploadUrl (object or function)
        notify: null,          // function (message) for error messages; default: SweetAlert2 toast, else TinyMCE
        iconCss: [CDN + 'boxicons@2.1.4/css/boxicons.min.css'], // Boxicons or Bootstrap Icons style sheets
        popularIcons: ('bxs-star bxs-heart bxs-user bxs-group bxs-phone bxs-envelope bxs-map bxs-time bxs-calendar bxs-check-circle ' +
            'bxs-info-circle bxs-help-circle bxs-home bxs-building-house bxs-briefcase bxs-graduation bxs-book bxs-award bxs-trophy ' +
            'bxs-wallet bxs-credit-card bxs-cart bxs-package bxs-truck bxs-file bxs-file-pdf bxs-download bxs-edit bxs-bulb bxs-rocket ' +
            'bxs-bar-chart-alt-2 bxs-cog bxs-shield bxs-lock bxs-like bxs-message-dots bxs-chat bxs-videos bxs-image bxs-camera ' +
            'bx-laptop bx-desktop bx-globe bx-right-arrow-alt bx-chevron-right bx-check bx-link ' +
            'bxl-whatsapp bxl-facebook bxl-instagram bxl-youtube bxl-linkedin bxl-github').split(' '),
        colors: ['#312e81', '#4f46e5', '#0ea5e9', '#1f2937', '#ffffff', '#16a34a', '#dc2626', '#ea580c', '#facc15'],
        linkPlaceholder: 'https://example.com/page'
    };

    // Kind → class printed in the page (styled by hoverkit-content.css)
    var PLACES = {
        left:   { text: 'Image Left',   cls: 'hk-img-left',   width: '40%' },
        center: { text: 'Image Center', cls: 'hk-img-center', width: '60%' },
        right:  { text: 'Image Right',  cls: 'hk-img-right',  width: '40%' },
        full:   { text: 'Full Width',   cls: 'hk-img-full',   width: '100%' }
    };

    function settingsOf(editor) {
        return Object.assign({}, DEFAULTS, editor.options.get('hoverkit'));
    }
    function valueOf(option) { return (typeof option === 'function' ? option() : option) || {}; }

    function notifyError(editor, message) {
        message = typeof message === 'string' ? message : message && message.message || 'Something went wrong. Please try again.';
        var settings = settingsOf(editor);
        if (settings.notify) settings.notify(message);
        else if (window.Swal) window.Swal.fire({ toast: true, position: 'top-end', icon: 'error', title: 'Image not added', text: message, timer: 5000, showConfirmButton: false });
        else editor.notificationManager.open({ type: 'error', text: message, timeout: 5000 });
    }

    // ── Upload ────────────────────────────────────────────────────────────────

    /** Stores one picture and resolves with its URL; rejects with a readable message. */
    function upload(editor, blob, name) {
        var settings = settingsOf(editor);
        if (!IMAGE_TYPES.test(blob.type)) return Promise.reject('Please choose a JPG, PNG, GIF, WEBP or AVIF image.');
        if (settings.upload) return Promise.resolve().then(function () { return settings.upload(blob, name); });
        if (!settings.uploadUrl) {
            // Nothing configured: the picture becomes part of the HTML. Fine for a trial, too heavy for a real site.
            return new Promise(function (resolve, reject) {
                var reader = new FileReader();
                reader.onload = function () { resolve(reader.result); };
                reader.onerror = function () { reject('This file could not be read.'); };
                reader.readAsDataURL(blob);
            });
        }
        var data = new FormData();
        data.append('file', blob, name || 'image');
        var fields = valueOf(settings.uploadFields);
        Object.keys(fields).forEach(function (key) { data.append(key, fields[key]); });
        return fetch(settings.uploadUrl, { method: 'POST', body: data, credentials: 'same-origin', headers: valueOf(settings.uploadHeaders) }).then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (json) {
                var url = json.url || json.location;
                if (res.ok && url) return url;
                throw typeof json.error === 'string' ? json.error
                    : res.status === 413 ? 'This image is too large. Please use a smaller one.'
                    : 'Upload failed (' + res.status + ').';
            });
        }, function () { throw 'Network error during upload.'; });
    }

    function pickAndUpload(editor, done) {
        var input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/jpeg,image/png,image/gif,image/webp,image/avif';
        input.addEventListener('change', function () {
            var file = input.files[0];
            if (!file) return;
            editor.setProgressState(true);
            upload(editor, file, file.name).then(done).catch(function (message) { notifyError(editor, message); })
                .then(function () { editor.setProgressState(false); });
        });
        input.click();
    }

    // ── Image placement ───────────────────────────────────────────────────────

    function selectedImage(editor) {
        var node = editor.selection.getNode();
        if (node.nodeName === 'IMG') return node;
        var figure = editor.dom.getParent(node, 'figure.image');
        return figure ? figure.querySelector('img') : null;
    }

    // A picture with a caption is moved together with its caption
    function imageBox(editor, img) {
        return editor.dom.getParent(img, 'figure.image') || img;
    }

    function setWidth(editor, img, width) {
        var box = imageBox(editor, img);
        editor.dom.setAttribs(img, { width: null, height: null });
        editor.dom.setStyles(img, { width: box === img ? width : '', height: '' });
        if (box !== img) {
            editor.dom.setStyle(box, 'width', width);
        }
        editor.nodeChanged();
    }

    function place(editor, img, kind) {
        var box = imageBox(editor, img);
        var wasFull = box.classList.contains(PLACES.full.cls);
        editor.undoManager.transact(function () {
            Object.keys(PLACES).forEach(function (k) { editor.dom.removeClass(box, PLACES[k].cls); });
            editor.dom.setStyles(box, { float: '', margin: '', 'margin-left': '', 'margin-right': '', display: '' });
            editor.dom.addClass(box, PLACES[kind].cls);
            if (kind === 'full' || wasFull || !box.style.width) setWidth(editor, img, PLACES[kind].width);
        });
        editor.nodeChanged();
    }

    function insertImage(editor, url, kind) {
        editor.undoManager.transact(function () {
            var img = editor.dom.create('img', { src: url, alt: '', 'class': PLACES[kind].cls, style: 'width: ' + PLACES[kind].width });
            var block = editor.dom.getParent(editor.selection.getStart(), 'p,h1,h2,h3,h4,h5,h6,ul,ol,blockquote,table', editor.getBody());
            if (!block) {
                editor.selection.setNode(img);
                return;
            }
            if (block.nodeName === 'P' && editor.dom.isEmpty(block)) {
                editor.dom.setHTML(block, '');
                block.appendChild(img);
            } else if (block.nodeName === 'P' && (kind === 'left' || kind === 'right')) {
                block.insertBefore(img, block.firstChild); // this paragraph then flows beside the picture
            } else {
                var holder = editor.dom.create('p');
                holder.appendChild(img);
                block.parentNode.insertBefore(holder, block);
            }
            editor.selection.select(img);
        });
        editor.nodeChanged();
        editor.focus();
    }

    function icon(x, width) {
        var lines = width >= 20 ? '' : x < 5 ? '<path d="M14 6h8v2h-8zm0 4h8v2h-8z"/>' : x > 10 ? '<path d="M2 6h8v2H2zm0 4h8v2H2z"/>' : '';
        return '<svg width="24" height="24"><rect x="' + x + '" y="5" width="' + width + '" height="9" rx="1"/>' + lines + '<path d="M2 17h20v2H2z"/></svg>';
    }

    function addImageTools(editor) {
        var ui = editor.ui.registry;
        ui.addIcon('hk-left', icon(2, 10));
        ui.addIcon('hk-center', icon(7, 10));
        ui.addIcon('hk-right', icon(12, 10));
        ui.addIcon('hk-full', icon(2, 20));
        ui.addIcon('hk-columns', '<svg width="24" height="24"><path d="M3 5h18v14H3zm2 2v10h3.7V7zm5.7 0v10h2.6V7zm4.6 0v10H19V7z" fill-rule="evenodd"/></svg>');

        // Highlights a button while test(selected image) is true
        function activeWhen(test) {
            return function (api) {
                var update = function () {
                    var img = selectedImage(editor);
                    api.setActive(!!img && test(img));
                };
                editor.on('NodeChange', update);
                update();
                return function () { editor.off('NodeChange', update); };
            };
        }

        Object.keys(PLACES).forEach(function (kind) {
            var isPlaced = activeWhen(function (img) { return imageBox(editor, img).classList.contains(PLACES[kind].cls); });

            // Main toolbar: adds a new picture, or moves the one that is selected
            ui.addToggleButton('hk' + kind, {
                icon: 'hk-' + kind,
                text: PLACES[kind].text,
                tooltip: 'Add an image here, or move the selected image',
                onSetup: isPlaced,
                onAction: function () {
                    var img = selectedImage(editor);
                    if (img) { place(editor, img, kind); return; }
                    var bookmark = editor.selection.getBookmark(2, true);
                    pickAndUpload(editor, function (url) {
                        editor.focus();
                        editor.selection.moveToBookmark(bookmark);
                        insertImage(editor, url, kind);
                    });
                }
            });
            // Small toolbar on the picture itself
            ui.addToggleButton('hkmove' + kind, {
                icon: 'hk-' + kind,
                tooltip: PLACES[kind].text,
                onSetup: isPlaced,
                onAction: function () { var img = selectedImage(editor); if (img) place(editor, img, kind); }
            });
        });

        ui.addMenuButton('hksize', {
            text: 'Size',
            tooltip: 'Image width',
            fetch: function (callback) {
                var sizes = [['Small (25%)', '25%'], ['Medium (40%)', '40%'], ['Half (50%)', '50%'], ['Large (75%)', '75%'], ['Full (100%)', '100%'], ['Original size', '']];
                callback(sizes.map(function (size) {
                    return {
                        type: 'menuitem',
                        text: size[0],
                        onAction: function () {
                            var img = selectedImage(editor);
                            if (img) editor.undoManager.transact(function () { setWidth(editor, img, size[1]); });
                        }
                    };
                }));
            }
        });
        ui.addToggleButton('hkmobile', {
            text: 'Mobile image',
            tooltip: 'Optional: another picture for phones',
            onSetup: activeWhen(function (img) { return img.hasAttribute('data-mobile-src'); }),
            onAction: function () { var img = selectedImage(editor); if (img && editor.hoverkit) editor.hoverkit.mobileImage(img); }
        });
        ui.addButton('hkdelete', {
            icon: 'remove',
            tooltip: 'Delete image',
            onAction: function () {
                var img = selectedImage(editor);
                if (img) editor.undoManager.transact(function () { editor.dom.remove(imageBox(editor, img)); });
            }
        });
        ui.addContextToolbar('hkimagetools', {
            predicate: function (node) { return node.nodeName === 'IMG' && !node.hasAttribute('data-mce-object'); },
            items: 'hkmoveleft hkmovecenter hkmoveright hkmovefull | hksize | hkmobile | image link | hkdelete',
            position: 'node',
            scope: 'node'
        });

        ui.addMenuButton('hkcolumns', {
            icon: 'hk-columns',
            text: 'Columns',
            tooltip: 'Add a row with columns',
            fetch: function (callback) {
                callback([['2 columns', [6, 6]], ['3 columns', [4, 4, 4]], ['4 columns', [3, 3, 3, 3]], ['Small left, big right', [4, 8]], ['Big left, small right', [8, 4]], ['1 column (full width)', [12]]].map(function (layout) {
                    return { type: 'menuitem', text: layout[0], onAction: function () { insertRow(editor, layout[1]); } };
                }));
            }
        });

        // The normal align buttons do the same job when a picture is selected
        var byCommand = { JustifyLeft: 'left', JustifyCenter: 'center', JustifyRight: 'right' };
        editor.on('BeforeExecCommand', function (e) {
            var img = byCommand[e.command] && selectedImage(editor);
            if (img) { e.preventDefault(); place(editor, img, byCommand[e.command]); }
        });
        // Dragging a corner: keep the size as % so that the picture also fits smaller screens
        editor.on('ObjectResized', function (e) {
            if (e.target.nodeName !== 'IMG' || e.target.hasAttribute('data-mce-object')) return;
            var box = imageBox(editor, e.target);
            var parent = editor.dom.getParent(box.parentNode, editor.dom.isBlock) || editor.getBody();
            var style = getComputedStyle(parent);
            var room = parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
            setWidth(editor, e.target, Math.min(100, Math.max(5, Math.round(e.width / room * 100))) + '%');
        });
    }

    // ── Hover tools ───────────────────────────────────────────────────────────

    var LABELS = { icon: 'Icon', image: 'Image', link: 'Link', text: 'Text', item: 'List item', list: 'List', cell: 'Table', media: 'Video', card: 'Card', column: 'Column', row: 'Row', block: 'Section' };


    var CSS = '.hk-frame{position:fixed;overflow:hidden;pointer-events:none;z-index:1240}' +
        '.hk-line{position:absolute;border:2px solid #4f46e5;border-radius:3px;display:none}.hk-line.hk-box{border-style:dashed;border-color:#ea580c}' +
        '.hk-drop{position:absolute;display:none;background:#ea580c;border-radius:3px}.hk-drop.hk-area{background:rgba(234,88,12,.22);outline:3px solid #ea580c}' +
        '.hk-drop span{position:absolute;left:4px;top:4px;background:#ea580c;color:#fff;font:600 12px/20px sans-serif;padding:0 8px;border-radius:3px;white-space:nowrap}' +
        '.hk-ghost{position:fixed;z-index:1260;pointer-events:none;width:120px;opacity:.8;border-radius:6px;box-shadow:0 4px 16px rgba(0,0,0,.4);display:none}' +
        '.hk-ghost.hk-name{width:auto;background:#b3400a;color:#fff;font:600 13px/28px sans-serif;padding:0 12px}.hk-shield{position:fixed;inset:0;z-index:1255;cursor:grabbing}.hk-bar b.hk-grip{cursor:grab}.hk-bar b.hk-grip::before{content:"\\2725";margin-right:5px}' +
        '.hk-bar{position:fixed;z-index:1250;display:none;align-items:center;background:#312e81;border-radius:5px;box-shadow:0 2px 10px rgba(0,0,0,.3);padding:2px;max-width:96vw;flex-wrap:wrap}' +
        '.hk-line.hk-part{border:2px dotted #16a34a}.hk-bar.hk-part{background:#166534}.hk-bar.hk-box{background:#b3400a}.hk-bar b{color:#fff;font:600 12px/26px sans-serif;padding:0 8px;opacity:.85;white-space:nowrap}' +
        '.hk-bar button{border:0;background:none;color:#fff;font:600 12px/18px sans-serif;height:26px;min-width:26px;padding:0 7px;border-radius:4px;white-space:nowrap;cursor:pointer}' +
        '.hk-bar button:hover,.hk-bar button:focus-visible,.hk-bar button.hk-on{background:rgba(255,255,255,.28)}' +
        '.hk-bar:not(.hk-chip)::after{content:"";position:absolute;left:0;right:0;top:100%;height:6px}' +
        '.hk-bar.hk-chip:not(:hover):not(:focus-within) button{display:none}.hk-bar.hk-chip:not(:hover):not(:focus-within){opacity:.8}.hk-bar.hk-chip b{line-height:20px;order:1}' +
        '.hk-panel{position:fixed;z-index:1270;width:330px;max-width:94vw;background:#fff;color:#212529;border-radius:8px;box-shadow:0 8px 32px rgba(0,0,0,.35);padding:14px;font:14px/1.4 sans-serif}' +
        '.hk-panel *{box-sizing:border-box}.hk-panel h6{margin:0 0 10px;font-size:15px;color:#312e81}.hk-panel label{display:block;margin-bottom:10px;font-weight:600;color:#212529}' +
        '.hk-panel input[type=text],.hk-panel input[type=search]{display:block;width:100%;margin-top:4px;padding:7px 9px;border:1px solid #c5ced6;border-radius:5px;background:#fff;color:#212529;font-weight:400}' +
        '.hk-panel .hk-x{position:absolute;right:8px;top:8px;border:0;background:none;font-size:20px;line-height:1;color:#555;cursor:pointer}' +
        '.hk-grid{display:grid;grid-template-columns:repeat(8,1fr);gap:2px;height:190px;overflow:auto;margin:8px 0;border:1px solid #e3e8ec;border-radius:5px;padding:4px}' +
        '.hk-grid button{border:0;background:none;font-size:22px;height:34px;color:#312e81;border-radius:4px;cursor:pointer;padding:0}.hk-grid button:hover,.hk-grid .hk-on{background:#e0e7ff}' +
        '.hk-row{display:flex;align-items:center;gap:6px;margin-bottom:10px;flex-wrap:wrap}.hk-row>span{font-weight:600;width:48px}.hk-row input[type=range]{flex:1}' +
        '.hk-row input[type=number]{width:64px;padding:3px 5px;border:1px solid #c5ced6;border-radius:4px;background:#fff;color:#212529}' +
        '.hk-swatch{width:22px;height:22px;border-radius:50%;border:1px solid #aab4bc;cursor:pointer;padding:0}.hk-row input[type=color]{width:32px;height:26px;padding:0;border:0;background:none}' +
        '.hk-preview{display:block;max-width:100%;max-height:180px;margin:0 auto 12px;border-radius:5px}.hk-actions{display:flex;gap:8px}.hk-actions button{border:0;border-radius:5px;padding:7px 14px;font-weight:600;cursor:pointer;background:#e9eef2;color:#212529}.hk-actions .hk-main{background:#312e81;color:#fff}' +
        'body.tox-fullscreen .swal2-container{z-index:1400}';

    function make(tag, cls, parent) {
        var node = document.createElement(tag);
        if (cls) node.className = cls;
        if (parent) parent.appendChild(node);
        return node;
    }

    var iconSets = {};
    /** Names of all icons in the given style sheets; also makes them visible in this page. */
    function loadIcons(settings) {
        var key = settings.iconCss.join('|');
        if (!iconSets[key]) {
            settings.iconCss.forEach(function (href) {
                var link = make('link', '', document.head);
                link.rel = 'stylesheet';
                link.href = href;
            });
            iconSets[key] = Promise.all(settings.iconCss.map(function (href) {
                return fetch(href).then(function (res) { return res.ok ? res.text() : ''; }, function () { return ''; });
            })).then(function (sheets) {
                var names = [];
                sheets.join('\n').replace(/\.((?:bx[sl]?|bi)-[a-z0-9-]+)::?before\s*\{\s*content/g, function (all, name) { names.push(name); });
                return settings.popularIcons.filter(function (name) { return names.indexOf(name) > -1; })
                    .concat(names.filter(function (name) { return settings.popularIcons.indexOf(name) < 0; }));
            });
        }
        return iconSets[key];
    }
    /** "bxs-star" → "bx bxs-star", "bi-star" → "bi bi-star" */
    function iconClass(name) { return (name.indexOf('bi-') === 0 ? 'bi ' : 'bx ') + name; }

    function toHex(color) {
        var parts = (color.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3);
        return '#' + parts.map(function (n) { return ('0' + Math.round(n).toString(16)).slice(-2); }).join('');
    }

    // ── Rows and columns (Bootstrap: 12 parts in one line, one below the other on phones) ──

    var WIDTH = /^col(-(sm|md|lg|xl|xxl))?(-(\d+|auto))?$/;
    var BLANK = '<p>Write your text here.</p>';

    function columnsOf(row) {
        return Array.from(row.children).filter(function (c) { return /(^|\s)col(-|\s|$)/.test(c.className); });
    }
    /** Width of a column on a computer screen, in twelfths */
    function spanOf(column) {
        var span = 0;
        ['', 'sm-', 'md-', 'lg-', 'xl-', 'xxl-'].forEach(function (size) {
            var hit = column.className.match(new RegExp('(?:^|\\s)col-' + size + '(\\d+)(?=\\s|$)'));
            if (hit) span = Number(hit[1]);
        });
        return span || Math.round(column.offsetWidth / column.parentNode.offsetWidth * 12) || 12;
    }
    function setSpan(editor, column, span) {
        var rest = Array.from(column.classList).filter(function (c) { return !WIDTH.test(c); });
        editor.dom.setAttrib(column, 'class', ['col-md-' + span].concat(rest).join(' '));
    }
    function sum(columns) {
        return columns.reduce(function (total, c) { return total + spanOf(c); }, 0);
    }
    function equalSpan(count) { return count <= 4 ? 12 / count : 4; }

    /** Adds a row below the place where the cursor is; spans: for example [6, 6] or [4, 8] */
    function insertRow(editor, spans) {
        var dom = editor.dom, body = editor.getBody();
        var row;
        editor.undoManager.transact(function () {
            var at = editor.selection.getStart();
            var block = null;
            for (var n = at; n && n !== body; n = n.parentNode) {
                if (n.classList && n.classList.contains('row')) block = n;                // below the whole row
                else if (!block && /^(P|H[1-6]|UL|OL|TABLE|BLOCKQUOTE|PRE|FIGURE|DETAILS)$/.test(n.nodeName)) block = n;
                else if (block && /^(UL|OL|TABLE|BLOCKQUOTE|DETAILS)$/.test(n.nodeName)) block = n;
            }
            row = dom.create('div', { 'class': 'row' }, spans.map(function (s) { return '<div class="col-md-' + s + ' mb-4">' + BLANK + '</div>'; }).join(''));
            if (!block) body.appendChild(row);
            else if (block.nodeName === 'P' && dom.isEmpty(block)) block.parentNode.replaceChild(row, block);
            else dom.insertAfter(row, block);
            if (!row.nextSibling && row.parentNode === body) dom.insertAfter(dom.create('p', {}, '<br data-mce-bogus="1">'), row);
            editor.selection.select(row.querySelector('p'), true); // typing replaces the sample text
        });
        editor.focus();
        editor.nodeChanged();
        row.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }

    function attach(editor) {
        var settings = settingsOf(editor);
        var dom = editor.dom;
        var body = editor.getBody();
        var win = editor.getWin();
        var doc = editor.getDoc();
        var iframe = editor.iframeElement;

        if (!document.getElementById('hk-style')) {
            var style = make('style', '', document.head);
            style.id = 'hk-style';
            style.textContent = CSS;
        }
        var frame = make('div', 'hk-frame', document.body);
        var line = make('div', 'hk-line', frame);
        var boxLine = make('div', 'hk-line hk-box', frame);
        var partLine = make('div', 'hk-line hk-part', frame);
        var dropMark = make('div', 'hk-drop', frame);
        var bar = make('div', 'hk-bar', document.body);
        var boxBar = make('div', 'hk-bar hk-box', document.body);
        var partBar = make('div', 'hk-bar hk-part', document.body); // the section of the page around it
        var ghost = make('img', 'hk-ghost', document.body);
        var ghostName = make('div', 'hk-ghost hk-name', document.body);
        var shield = null;
        var panel = null, current = null, currentBox = null, pending = null, showTimer, hideTimer, drag = null, keepUntil = 0, pinned = false;

        // ── What is under the pointer ─────────────────────────────────────────

        function isIcon(el) {
            return (el.nodeName === 'I' || el.nodeName === 'SPAN') && /(^|\s)(bx|bx[sl]?-[\w-]+|bi|bi-[\w-]+|fa[srb]?|fa-[\w-]+)(\s|$)/.test(el.className) && !el.textContent.trim();
        }
        function isColumn(el) {
            return /(^|\s)col(-|\s|$)/.test(el.className) && el.parentNode.classList.contains('row');
        }
        function looksLikeCard(el) {
            var s = win.getComputedStyle(el);
            return /(^|\s)(card|alert)(\s|$)/.test(el.className) || s.boxShadow !== 'none' || parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderLeftWidth) > 0 ||
                (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent') || s.backgroundImage !== 'none';
        }
        function onlyImage(el) {
            return !el.textContent.trim() && !!el.querySelector('img') && !el.querySelector('i,iframe,video');
        }

        /** { el, kind, unit } – unit is what gets copied or deleted (the whole column for a card in a row) */
        function classify(el) {
            function found(kind, unit) { return { el: el, kind: kind, unit: unit || el }; }
            if (isIcon(el)) return found('icon');
            if (el.hasAttribute('data-mce-object') || el.classList.contains('mce-preview-object')) return found('media');
            switch (el.nodeName) {
                case 'IMG': return found('image', imageBox(editor, el));
                case 'A': return el.hasAttribute('href') ? found('link') : null;
                case 'H1': case 'H2': case 'H3': case 'H4': case 'H5': case 'H6': return found('heading');
                case 'P': return onlyImage(el) ? null : found('text');
                case 'LI': return found('item');
                case 'UL': case 'OL': return found('list');
                case 'TD': case 'TH': return found('cell', dom.getParent(el, 'table'));
                case 'DIV': if (el.classList.contains('row') && columnsOf(el).length) return found('row');
                // falls through
                case 'SECTION': case 'ARTICLE': case 'BLOCKQUOTE': case 'DETAILS': case 'PRE':
                    if (isColumn(el)) return found(el.children.length === 1 && el.firstElementChild.nodeName === 'DIV' && looksLikeCard(el.firstElementChild) ? 'card' : 'column');
                    if (looksLikeCard(el)) return found('card', isColumn(el.parentNode) && el.parentNode.children.length === 1 ? el.parentNode : el);
                    return found('block');
            }
            return null;
        }
        function firstFrom(el, test) {
            for (; el && el !== body && body.contains(el); el = el.parentNode) {
                var info = el.nodeType === 1 && classify(el);
                if (info && (!test || test(info))) return info;
            }
            return null;
        }
        function isBox(info) { return info.kind === 'card' || info.kind === 'column' || info.kind === 'cell'; }

        // ── Drawing ───────────────────────────────────────────────────────────

        function frameRect() {
            var r = iframe.getBoundingClientRect();
            // The toolbar stays on top of the text while the page scrolls
            var header = editor.getContainer().querySelector('.tox-editor-header');
            var top = Math.max(r.top, 0, header ? header.getBoundingClientRect().bottom : 0);
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, visibleTop: top, visibleBottom: Math.min(r.bottom, window.innerHeight) };
        }
        function placeFrame() {
            var f = frameRect();
            frame.style.cssText = 'left:' + f.left + 'px;top:' + f.top + 'px;width:' + (f.right - f.left) + 'px;height:' + (f.bottom - f.top) + 'px;clip-path:inset(' + (f.visibleTop - f.top) + 'px 0 0 0)';
        }
        function outline(node, info) {
            if (!info) { node.style.display = 'none'; return; }
            var r = info.el.getBoundingClientRect();
            node.style.cssText = 'display:block;left:' + (r.left - 3) + 'px;top:' + (r.top - 3) + 'px;width:' + (r.width + 6) + 'px;height:' + (r.height + 6) + 'px';
        }
        function button(parent, text, title, action, on) {
            var b = make('button', on ? 'hk-on' : '', parent);
            b.type = 'button';
            b.innerHTML = text;
            b.title = title;
            b.setAttribute('aria-label', title);
            b.addEventListener('click', function (e) { e.preventDefault(); action(b, e); });
        }

        /** Width, order and number of columns; opens from the Columns button of a card, column or row */
        function fillLayout(target, info) {
            target.innerHTML = '';
            var column = info.kind === 'row' ? null : info.unit;
            var row = column ? column.parentNode : info.el;
            var columns = columnsOf(row);
            var at = columns.indexOf(column);
            function act(action) {
                change(action);
                refresh();
                if (target.style.display !== 'none') fillLayout(target, info);
            }
            button(target, '‹', 'Back', function () { refresh(); });
            if (column) {
                var now = spanOf(column);
                [['1/4', 3], ['1/3', 4], ['1/2', 6], ['2/3', 8], ['3/4', 9], ['Full', 12]].forEach(function (w) {
                    button(target, w[0], 'Column width ' + w[0], function () { act(function () { setSpan(editor, column, w[1]); }); }, now === w[1]);
                });
                if (at > 0) button(target, '←', 'Move this column to the left', function () { act(function () { row.insertBefore(column, columns[at - 1]); }); });
                if (at < columns.length - 1) button(target, '→', 'Move this column to the right', function () { act(function () { dom.insertAfter(column, columns[at + 1]); }); });
            }
            button(target, 'Equal', 'Give all columns the same width', function () {
                act(function () { columns.forEach(function (c) { setSpan(editor, c, equalSpan(columns.length)); }); });
            });
            button(target, '+ Column', 'Add an empty column', function () {
                act(function () {
                    var near = column || columns[columns.length - 1];
                    var oneLine = sum(columns) === 12 && columns.length < 4;
                    var added = dom.create('div', { 'class': near.className }, BLANK);
                    dom.insertAfter(added, near);
                    if (oneLine) columnsOf(row).forEach(function (c) { setSpan(editor, c, equalSpan(columns.length + 1)); });
                });
            });
            button(target, '+ Row', 'Add an empty row below, with the same columns', function () {
                act(function () {
                    var used = 0;
                    var html = columns.filter(function (c) { used += spanOf(c); return used <= 12; }).map(function (c) { return '<div class="' + dom.encode(c.className) + '">' + BLANK + '</div>'; });
                    dom.insertAfter(dom.create('div', { 'class': row.className }, html.join('')), row);
                });
            });
            [['Row ↑', 'Move the whole row up', 'previousElementSibling'], ['Row ↓', 'Move the whole row down', 'nextElementSibling']].forEach(function (m) {
                var other = row[m[2]];
                if (!other || other.hasAttribute('data-mce-bogus')) return;
                button(target, m[0], m[1], function () {
                    act(function () { if (m[2] === 'nextElementSibling') dom.insertAfter(row, other); else row.parentNode.insertBefore(row, other); });
                });
            });
        }

        function fill(target, info) {
            target.innerHTML = '';
            var el = info.el;
            var name = make('b', '', target);
            name.textContent = info.kind === 'heading' ? 'Heading' : info.kind === 'link' && /(^|\s)btn/.test(el.className) ? 'Button' : LABELS[info.kind];
            if (!/^(icon|link|item|cell)$/.test(info.kind)) {
                name.className = 'hk-grip';
                name.title = 'Drag to move';
                name.addEventListener('mousedown', function (e) { if (e.button === 0) startLabelDrag(e, info, name.textContent); });
            }

            if (info.kind === 'heading' || info.kind === 'text') {
                ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P'].forEach(function (tag) {
                    button(target, tag === 'P' ? 'Text' : tag, tag === 'P' ? 'Change to normal text' : 'Change to heading ' + tag.slice(1), function () { changeTag(el, tag); }, el.nodeName === tag);
                });
            }
            if (info.kind === 'icon') button(target, 'Change icon, color, size', 'Change icon, color and size', function () { iconPanel(el); });
            if (info.kind === 'link') {
                button(target, 'Change link', 'Change the address or text', function () { linkPanel(el); });
                button(target, 'Remove link', 'Keep the text, remove the link', function () { unlink(el); });
            }
            if (info.kind === 'image') {
                [['left', 'Left'], ['center', 'Center'], ['right', 'Right'], ['full', 'Full']].forEach(function (k) {
                    button(target, k[1], PLACES[k[0]].text, function () { place(editor, el, k[0]); refresh(); }, info.unit.classList.contains(PLACES[k[0]].cls));
                });
                ['25%', '50%', '75%'].forEach(function (w) {
                    button(target, w, 'Width ' + w, function () { change(function () { setWidth(editor, el, w); }); refresh(); });
                });
                button(target, 'Replace', 'Choose another picture', function () { replaceImage(el); });
                button(target, 'Mobile', 'Another picture for phones', function () { mobileImage(el); }, el.hasAttribute('data-mobile-src'));
                button(target, 'Link', 'Open a page when the picture is clicked', function () { linkPanel(el); });
                button(target, 'Edit', 'Description, caption and exact size', function () { hide(true); editor.focus(); editor.selection.select(el); editor.execCommand('mceImage'); });
            }
            if (info.kind === 'row' || isColumn(info.unit)) {
                button(target, 'Columns', 'Width, order and number of columns', function () { fillLayout(target, info); });
            }
            if (info.kind === 'cell') {
                [['+ Row ↑', 'Add row above', 'mceTableInsertRowBefore'], ['+ Row ↓', 'Add row below', 'mceTableInsertRowAfter'],
                    ['+ Col ←', 'Add column on the left', 'mceTableInsertColBefore'], ['+ Col →', 'Add column on the right', 'mceTableInsertColAfter']].forEach(function (c) {
                    button(target, c[0], c[1], function () { tableCommand(el, c[2]); });
                });
                button(target, 'Copy row', 'Duplicate this row', function () { duplicate({ el: el.parentNode, unit: el.parentNode, kind: 'tr' }); });
                button(target, '− Row', 'Delete this row', function () { tableCommand(el, 'mceTableDeleteRow'); });
                button(target, '− Col', 'Delete this column', function () { tableCommand(el, 'mceTableDeleteCol'); });
                button(target, 'Cell', 'Cell color, size and alignment', function () { tableCommand(el, 'mceTableCellProps'); });
                button(target, 'Style', 'Table width, border and style', function () { tableCommand(el, 'mceTableProps'); });
                button(target, 'Copy table', 'Duplicate the whole table', function () { duplicate(info); });
                button(target, 'Delete table', 'Delete the whole table', function () { remove(info); });
            } else {
                if (!/^(icon|link)$/.test(info.kind) && !isColumn(info.unit)) {
                    var block = info.kind === 'image' && onlyImage(info.unit.parentNode) && info.unit.parentNode.nodeName === 'P' ? info.unit.parentNode : info.unit;
                    if (block.previousElementSibling) button(target, '▲', 'Move up', function () { step(block, -1); });
                    if (block.nextElementSibling) button(target, '▼', 'Move down', function () { step(block, 1); });
                }
                if (/^(card|column|row|block)$/.test(info.kind)) {
                    button(target, 'Move to', 'Then click the place where it should go', function (b, e) { pickUp(e, info, false); });
                    button(target, 'Copy to', 'Then click the place where the copy should go', function (b, e) { pickUp(e, info, true); });
                }
                button(target, 'Duplicate', 'Make a copy of this', function () { duplicate(info); });
                button(target, 'Delete', 'Delete (Undo brings it back)', function () { remove(info); });
            }
            var up = firstFrom(info.unit.parentNode, function (p) { return p.unit !== info.unit; });
            if (up) {
                button(target, '⤴', 'Select the part around it: ' + (up.kind === 'heading' ? 'Heading' : LABELS[up.kind]), function () { show(up, isBox(up) ? up : null); });
            }
        }

        var GAP = 6; // keeps the bar off the edge of the element; the mouse can cross it (.hk-bar::after)
        function position(node, info) {
            var f = frameRect();
            var r = info.el.getBoundingClientRect();
            // Small label that opens on hover, so that it does not cover the lines above while moving the mouse
            var chip = /^(text|item|list|block|row|cell|media)$/.test(info.kind);
            node.classList.toggle('hk-chip', chip);
            node.style.display = 'flex';
            node.style.left = '0px';
            node.style.right = 'auto'; // a value left from the last time would stretch the bar
            var w = node.offsetWidth, h = node.offsetHeight;
            var boxed = node === boxBar;
            var top = f.top + r.top - (chip ? (info.kind === 'cell' ? 0 : h / 2) : h + GAP);
            if (top < f.visibleTop) top = r.height > 90 || chip ? f.visibleTop : f.top + r.bottom;
            if (chip || boxed) {
                // Right edge is fixed, so the opened label grows to the left and stays under the mouse
                node.style.left = 'auto';
                node.style.right = Math.max(4, Math.min(document.documentElement.clientWidth - f.left - r.right, document.documentElement.clientWidth - w - 4)) + 'px';
            } else {
                node.style.right = 'auto';
                node.style.left = Math.max(4, Math.min(f.left + r.left, document.documentElement.clientWidth - w - 4)) + 'px';
            }
            node.style.top = Math.max(f.visibleTop, Math.min(top, f.visibleBottom - h)) + 'px';
        }
        function overlap(a, b) {
            a = a.getBoundingClientRect();
            b = b.getBoundingClientRect();
            return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        }

        function show(info, box) {
            clearTimeout(hideTimer);
            if (box && info && box.unit === info.unit && box.kind !== 'cell') info = null;
            current = info;
            currentBox = box;
            pinned = false;
            placeFrame();
            outline(line, info);
            outline(boxLine, box);
            bar.style.display = boxBar.style.display = partBar.style.display = 'none';
            if (info) { fill(bar, info); position(bar, info); }
            if (box) {
                fill(boxBar, box);
                position(boxBar, box);
                if (info && overlap(bar, boxBar)) {
                    var f = frameRect();
                    var bottom = f.top + box.el.getBoundingClientRect().bottom;
                    boxBar.style.top = Math.min(box.kind === 'cell' ? bar.getBoundingClientRect().bottom : bottom, f.visibleBottom - boxBar.offsetHeight) + 'px';
                    if (overlap(bar, boxBar)) boxBar.style.top = bar.getBoundingClientRect().bottom + 2 + 'px';
                }
            }
            showPart(info, box);
        }
        /** Whole sections get their own bar in the middle, so that they can be moved from anywhere inside */
        function showPart(info, box) {
            var part = (info || box || {}).unit;
            while (part && part.parentNode !== body) part = part.parentNode;
            part = part && classify(part);
            if (!part || !/^(block|row|card)$/.test(part.kind) || [info, box].some(function (i) { return i && i.unit === part.unit; })) part = null;
            outline(partLine, part);
            if (!part) return;
            fill(partBar, part);
            partBar.style.display = 'flex';
            partBar.style.left = '0px';
            var f = frameRect();
            var r = part.el.getBoundingClientRect();
            var h = partBar.offsetHeight;
            partBar.style.left = Math.max(4, f.left + r.left + (r.width - partBar.offsetWidth) / 2) + 'px';
            var spots = [f.top + r.top - h - GAP, f.top + r.bottom - h, f.visibleBottom - h].map(function (t) { return Math.max(f.visibleTop, Math.min(t, f.visibleBottom - h)); });
            spots.some(function (top) {
                partBar.style.top = top + 'px';
                return ![bar, boxBar].some(function (b) { return b.style.display !== 'none' && overlap(b, partBar); });
            });
        }
        function hide(now) {
            clearTimeout(showTimer);
            clearTimeout(hideTimer);
            pending = null;
            hideTimer = setTimeout(function () {
                current = currentBox = null;
                [bar, boxBar, partBar, line, boxLine, partLine].forEach(function (n) { n.style.display = 'none'; });
            }, now === true ? 0 : 350);
        }
        function refresh() {
            if (current && !body.contains(current.el)) current = null;
            if (currentBox && !body.contains(currentBox.el)) currentBox = null;
            if (!current && !currentBox) { hide(true); return; }
            // An open bar stays under the mouse, so that its buttons can be used again and again
            var fixed = [bar, boxBar, partBar].filter(function (n) { return n.style.display !== 'none' && n.matches(':hover'); })[0];
            var spot = fixed && { left: fixed.style.left, right: fixed.style.right, top: fixed.style.top };
            keepUntil = Date.now() + 300;
            show(current, currentBox);
            if (fixed && fixed.style.display !== 'none') { Object.assign(fixed.style, spot); pinned = true; }
        }
        // Scrolling by the user hides the bars; scrolling caused by a button does not
        function onScroll() {
            if (panel) return;
            if (Date.now() < keepUntil) {
                placeFrame();
                outline(line, current);
                outline(boxLine, currentBox);
                partLine.style.display = 'none';
            } else hide(true);
        }

        // ── Actions ───────────────────────────────────────────────────────────

        function change(action) {
            editor.undoManager.transact(action);
            editor.nodeChanged();
        }

        function changeTag(el, tag) {
            var changed;
            change(function () {
                changed = dom.rename(el, tag.toLowerCase());
                // A fixed size would make every heading type look the same
                dom.setStyle(changed, 'font-size', '');
                changed.classList.remove('h1', 'h2', 'h3', 'h4', 'h5', 'h6');
            });
            show(classify(changed), currentBox);
        }

        function copyOf(node) {
            var copy = node.cloneNode(true);
            var all = [copy].concat(Array.from(copy.querySelectorAll('*')));
            var stamp = Date.now().toString(36);
            var ids = {};
            all.forEach(function (n) {
                n.removeAttribute('data-mce-selected');
                if (n.id) { ids[n.id] = n.id + '-' + stamp; n.id = ids[n.id]; }
            });
            // Accordions and tabs: the copy must open its own parts, not those of the original
            if (Object.keys(ids).length) {
                all.forEach(function (n) {
                    ['href', 'data-mce-href', 'data-bs-target', 'data-bs-parent', 'data-target', 'data-parent', 'aria-controls', 'aria-labelledby', 'for'].forEach(function (name) {
                        var value = n.getAttribute(name);
                        if (!value) return;
                        var hash = value.charAt(0) === '#' ? '#' : '';
                        var id = value.slice(hash.length);
                        if (ids.hasOwnProperty(id)) n.setAttribute(name, hash + ids[id]);
                    });
                });
            }
            return copy;
        }

        function duplicate(info) {
            var copy;
            change(function () {
                copy = copyOf(info.unit);
                dom.insertAfter(copy, info.unit);
                if (info.kind === 'link' || info.kind === 'icon') copy.parentNode.insertBefore(doc.createTextNode(' '), copy);
                if (info.unit.nodeName === 'TABLE') copy.parentNode.insertBefore(dom.create('p', {}, '<br data-mce-bogus="1">'), copy);
            });
            keepUntil = Date.now() + 300;
            copy.scrollIntoView({ block: 'nearest', behavior: 'instant' });
            refresh();
            outline(boxLine, { el: copy }); // shows where the copy is
        }

        /** Removes what a moved or deleted element leaves behind. */
        function tidy(parent) {
            while (parent && parent !== body && /^(A|P|FIGURE|UL|OL)$/.test(parent.nodeName) && dom.isEmpty(parent)) {
                var up = parent.parentNode;
                var keep = parent.nodeName === 'P' && up.children.length === 1;
                if (keep) { dom.setHTML(parent, '<br data-mce-bogus="1">'); return; }
                dom.remove(parent);
                parent = up;
            }
            if (parent && parent !== body && parent.classList.contains('row') && !parent.children.length) dom.remove(parent);
            if (!body.firstChild) dom.setHTML(body, '<p><br data-mce-bogus="1"></p>');
        }

        function remove(info) {
            hide(true);
            change(function () {
                var parent = info.unit.parentNode;
                dom.remove(info.unit);
                tidy(parent);
            });
            editor.focus();
        }

        function step(el, way) {
            change(function () {
                if (way < 0) el.parentNode.insertBefore(el, el.previousElementSibling);
                else dom.insertAfter(el, el.nextElementSibling);
            });
            keepUntil = Date.now() + 300;
            el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
            refresh();
        }

        function tableCommand(cell, command) {
            hide(true);
            editor.focus();
            editor.selection.setCursorLocation(cell, 0);
            editor.execCommand(command);
        }

        function replaceImage(img) {
            pickAndUpload(editor, function (url) {
                change(function () {
                    dom.setAttribs(img, { src: url, srcset: null, height: null });
                });
            });
        }

        function unlink(a) {
            hide(true);
            change(function () { dom.remove(a, true); });
        }

        // ── Small windows ─────────────────────────────────────────────────────

        function closePanel() {
            if (panel) panel.remove();
            panel = null;
        }
        function openPanel(title, el) {
            closePanel();
            var f = frameRect();
            var r = el.getBoundingClientRect();
            panel = make('div', 'hk-panel', document.body);
            panel.setAttribute('role', 'dialog');
            panel.setAttribute('aria-label', title);
            make('h6', '', panel).textContent = title;
            button(panel, '×', 'Close', function () { closePanel(); hide(true); });
            panel.lastChild.className = 'hk-x';
            panel.addEventListener('keydown', function (e) {
                if (e.key === 'Escape') { e.stopPropagation(); closePanel(); editor.focus(); }
            });
            panel.moveNear = function () {
                var top = f.top + r.bottom + 8;
                if (top + panel.offsetHeight > window.innerHeight - 8) top = window.innerHeight - panel.offsetHeight - 8;
                panel.style.top = Math.max(8, top) + 'px';
                panel.style.left = Math.max(8, Math.min(f.left + r.left, window.innerWidth - panel.offsetWidth - 8)) + 'px';
            };
            bar.style.display = boxBar.style.display = partBar.style.display = partLine.style.display = 'none';
            return panel;
        }
        function field(parent, text, value, type) {
            var label = make('label', '', parent);
            label.textContent = text;
            var input = make('input', '', label);
            input.type = type || 'text';
            input.value = value;
            return input;
        }

        function linkPanel(el) {
            var a = el.nodeName === 'A' ? el : dom.getParent(el, 'a[href]');
            var p = openPanel(a ? 'Change link' : 'Add link', el);
            // The text can be changed here only when it has no icon or formatting inside
            var plain = a && !a.children.length;
            var text = plain ? field(p, 'Text', a.textContent) : null;
            var href = field(p, 'Link (page address, tel: or mailto:)', a ? a.getAttribute('href') : '');
            href.placeholder = settings.linkPlaceholder;
            var tabLabel = make('label', '', p);
            var tab = make('input', '', tabLabel);
            tab.type = 'checkbox';
            tab.checked = !!a && a.target === '_blank';
            tabLabel.appendChild(document.createTextNode(' Open in a new tab'));
            var actions = make('div', 'hk-actions', p);
            function save() {
                var url = href.value.trim();
                if (!url || /^\s*(javascript|data|vbscript):/i.test(url)) { href.focus(); href.style.borderColor = '#dc3545'; return; }
                if (/^www\./i.test(url)) url = 'https://' + url;
                else if (/^[^\s@\/:]+@[^\s@\/]+\.[^\s@\/]+$/.test(url)) url = 'mailto:' + url;
                change(function () {
                    if (!a) {
                        a = dom.create('a');
                        el.parentNode.insertBefore(a, el);
                        a.appendChild(el);
                    }
                    dom.setAttribs(a, { href: url, target: tab.checked ? '_blank' : null, rel: tab.checked ? 'noopener' : null });
                    if (text && text.value.trim() && text.value !== a.textContent) a.textContent = text.value;
                });
                closePanel();
                hide(true);
            }
            button(actions, 'Save', 'Save the link', save);
            actions.lastChild.className = 'hk-main';
            if (a) {
                button(actions, 'Remove link', 'Keep the content, remove the link', function () { closePanel(); unlink(a); });
                button(actions, 'Open', 'Open this link in a new tab', function () { if (/^(https?:|\/)/i.test(href.value.trim())) window.open(href.value.trim(), '_blank', 'noopener'); });
            }
            p.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.nodeName === 'INPUT') { e.preventDefault(); save(); } });
            p.moveNear();
            href.focus();
        }

        /** Another picture for phones, kept in data-mobile-src (shown by hoverkit-page.js) */
        function mobileImage(img) {
            function set(url) {
                change(function () {
                    if (url) img.setAttribute('data-mobile-src', url); else img.removeAttribute('data-mobile-src');
                });
            }
            function choose() { pickAndUpload(editor, set); }
            var now = img.getAttribute('data-mobile-src');
            if (!now) { choose(); return; }
            var p = openPanel('Mobile image', img);
            make('p', '', p).textContent = 'Phones show this picture instead of the desktop one.';
            var preview = make('img', 'hk-preview', p);
            preview.alt = 'Mobile image';
            preview.src = now;
            var actions = make('div', 'hk-actions', p);
            button(actions, 'Change', 'Choose another picture for phones', function () { closePanel(); choose(); });
            actions.lastChild.className = 'hk-main';
            button(actions, 'Remove', 'Show the desktop picture on phones too', function () { closePanel(); set(''); });
            p.moveNear();
            actions.firstChild.focus();
        }

        function iconPanel(icon) {
            var p = openPanel('Change icon', icon);
            var css = win.getComputedStyle(icon);
            var search = make('input', '', p);
            search.type = 'search';
            search.placeholder = 'Search: phone, book, user…';
            search.setAttribute('aria-label', 'Search icons');
            var grid = make('div', 'hk-grid', p);

            // Live preview while a slider moves; one Undo step when it stops
            function live(name, value) { editor.undoManager.ignore(function () { dom.setStyle(icon, name, value); }); outline(line, classify(icon)); }
            function done() { editor.undoManager.add(); editor.nodeChanged(); }

            var colors = make('div', 'hk-row', p);
            make('span', '', colors).textContent = 'Color';
            settings.colors.forEach(function (c) {
                button(colors, '', c, function () { live('color', c); picker.value = c; done(); });
                colors.lastChild.className = 'hk-swatch';
                colors.lastChild.style.background = c;
            });
            var picker = make('input', '', colors);
            picker.type = 'color';
            picker.value = toHex(css.color);
            picker.title = 'Any other color';
            picker.addEventListener('input', function () { live('color', picker.value); });
            picker.addEventListener('change', done);

            var sizes = make('div', 'hk-row', p);
            make('span', '', sizes).textContent = 'Size';
            var range = make('input', '', sizes);
            var number = make('input', '', sizes);
            range.type = 'range';
            number.type = 'number';
            [range, number].forEach(function (input) {
                input.min = 12;
                input.max = 150;
                input.value = Math.round(parseFloat(css.fontSize));
                input.setAttribute('aria-label', 'Icon size in pixels');
                input.addEventListener('input', function () {
                    var size = Math.min(150, Number(input.value));
                    if (size < 12) return;
                    (input === range ? number : range).value = size;
                    live('font-size', size + 'px');
                });
                input.addEventListener('change', done);
            });

            function choose(name) {
                change(function () {
                    var rest = Array.from(icon.classList).filter(function (c) {
                        return allNames.indexOf(c) < 0 && !/^(bx|bi|bi-.+|fa[srb]?|fa-.+)$/.test(c);
                    });
                    dom.setAttrib(icon, 'class', [iconClass(name)].concat(rest).join(' '));
                });
                draw();
            }
            var allNames = [];
            function draw() {
                var words = search.value.trim().toLowerCase().split(/\s+/);
                var hits = allNames.filter(function (n) { return words.every(function (w) { return n.indexOf(w) > -1; }); });
                grid.innerHTML = '';
                hits.slice(0, 320).forEach(function (name) {
                    button(grid, '<i class="' + iconClass(name) + '"></i>', name.replace(/^(bx[sl]?|bi)-/, '').replace(/-/g, ' '), function () { choose(name); }, icon.classList.contains(name));
                });
                if (!hits.length) grid.textContent = allNames.length ? 'No icon found' : 'Loading…';
            }
            search.addEventListener('input', draw);
            draw();
            p.moveNear();
            search.focus();
            loadIcons(settings).then(function (names) { allNames = names; if (panel === p) draw(); });
        }

        // ── Pointer ───────────────────────────────────────────────────────────

        function onMove(e) {
            if (drag) { dragMove(e); return; }
            if (panel || e.buttons || editor.mode.isReadOnly()) return;
            // Selected text shows its own formatting bar
            if (win.getSelection().toString().trim()) { if (current || currentBox) hide(true); return; }
            var el = e.target.nodeType === 1 ? e.target : e.target.parentNode;
            // A selected image has its own toolbar and resize corners: keep that area free
            var picked = body.querySelector('img[data-mce-selected]');
            if (picked && distance(picked.getBoundingClientRect(), e.clientX, e.clientY) < 24) {
                if (current || currentBox || pending) hide(true);
                return;
            }
            if (!el || !el.closest || el.closest('[data-mce-bogus]')) return;
            var info = firstFrom(el);
            var box = info && (isBox(info) ? info : firstFrom(info.el.parentNode, isBox));
            if (!info) { if (current || currentBox) { if (pending !== 'hide') { hide(); pending = 'hide'; } } return; }
            if (box && box.el === info.el) info = null;
            var same = (info ? info.el : null) === (current ? current.el : null) && (box ? box.el : null) === (currentBox ? currentBox.el : null);
            if (same && pinned) { show(info, box); return; } // back from a bar: put it next to its element again
            if (same) { clearTimeout(showTimer); clearTimeout(hideTimer); pending = null; return; }
            var key = info ? info.el : box.el;
            if (pending === key) return;
            pending = key;
            clearTimeout(showTimer);
            showTimer = setTimeout(function () { pending = null; show(info, box); }, 140);
        }

        // ── Dragging images ───────────────────────────────────────────────────

        var BLOCKS = /^(P|H[1-6]|UL|OL|BLOCKQUOTE|PRE|FIGURE|DETAILS|HR)$/;

        function distance(r, x, y) {
            return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
        }
        /** Where the image would go: { how: left|right|before|after|into|swap, el } */
        function findDrop(x, y) {
            var el = doc.elementFromPoint(x, y);
            if (!el || el === doc.documentElement) el = body;
            if (!body.contains(el) || el.closest('[data-mce-bogus]')) return null;
            if (!drag.img) {
                if (drag.box !== el && drag.box.contains(el)) return null;
                if (drag.box === el) return null;
                if (/^(card|column|row|block)$/.test(drag.kind)) return findBoxDrop(el, x, y);
            }
            if (drag.img && el.nodeName === 'IMG' && el !== drag.img && !el.hasAttribute('data-mce-object')) {
                var box = el.getBoundingClientRect();
                var part = (y - box.top) / box.height;
                if (part > 0.25 && part < 0.75 && !drag.copy && !dom.getParent(el, 'figure') && drag.box === drag.img) return { how: 'swap', el: el };
            }
            var block = null;
            for (var n = el; n && n !== body && !/^(DIV|SECTION|ARTICLE|TD|TH)$/.test(n.nodeName); n = n.parentNode) {
                if (BLOCKS.test(n.nodeName) && n !== drag.box) block = n;
            }
            if (block) {
                var r = block.getBoundingClientRect();
                var own = onlyImage(block);
                if (drag.img && (!own || block.contains(drag.img))) {
                    if (x < r.left + r.width * 0.25) return { how: 'left', el: block };
                    if (x > r.right - r.width * 0.25) return { how: 'right', el: block };
                }
                return { how: y < r.top + r.height / 2 ? 'before' : 'after', el: block };
            }
            var holder = el;
            while (holder !== body && !/^(DIV|SECTION|ARTICLE|TD|TH)$/.test(holder.nodeName)) holder = holder.parentNode;
            for (;;) {
                var nearest = null, best = Infinity;
                Array.from(holder.children).forEach(function (child) {
                    if (child.hasAttribute('data-mce-bogus') || child.nodeName === 'BR' || child === drag.box) return;
                    var d = distance(child.getBoundingClientRect(), x, y);
                    if (d < best) { best = d; nearest = child; }
                });
                if (!nearest || /^(TD|TH)$/.test(holder.nodeName) && !BLOCKS.test(nearest.nodeName)) return { how: 'into', el: holder };
                if (holder.classList.contains('row')) { holder = nearest; continue; } // a picture must be inside a column
                var nr = nearest.getBoundingClientRect();
                return { how: y < nr.top + nr.height / 2 ? 'before' : 'after', el: nearest };
            }
        }

        function nearestChild(holder, x, y) {
            var nearest = null, best = Infinity;
            Array.from(holder.children).forEach(function (child) {
                if (child.hasAttribute('data-mce-bogus') || child.nodeName === 'BR' || child === drag.box) return;
                var d = distance(child.getBoundingClientRect(), x, y);
                if (d < best) { best = d; nearest = child; }
            });
            return nearest;
        }
        /** Cards and other boxes: into a column, beside a column, or between the parts of the page */
        function findBoxDrop(el, x, y) {
            var holder = el;
            while (holder !== body && !isColumn(holder) && !/^(TD|TH)$/.test(holder.nodeName)) {
                if (holder.classList.contains('row') && columnsOf(holder).length) {
                    holder = nearestChild(holder, x, y) || holder.parentNode;
                    break;
                }
                var info = classify(holder);
                if (info && info.kind === 'block') break;
                holder = holder.parentNode;
            }
            if (drag.box.contains(holder)) return null;
            if (isColumn(holder) && /^(card|column)$/.test(drag.kind)) {
                var c = holder.getBoundingClientRect();
                if (x < c.left + c.width * 0.18) return { how: 'colBefore', el: holder };
                if (x > c.right - c.width * 0.18) return { how: 'colAfter', el: holder };
            }
            var child = nearestChild(holder, x, y);
            if (!child) return { how: 'into', el: holder };
            var r = child.getBoundingClientRect();
            return { how: y < r.top + r.height / 2 ? 'before' : 'after', el: child };
        }

        var HINTS = { colBefore: 'New column here', colAfter: 'New column here', left: 'Left, text beside it', right: 'Right, text beside it', before: 'Place here', after: 'Place here', into: 'Place inside', swap: 'Swap pictures' };
        function markDrop(drop) {
            if (!drop) { dropMark.style.display = 'none'; return; }
            var r = drop.el.getBoundingClientRect();
            var area = drop.how === 'into' || drop.how === 'swap';
            var box = { left: r.left, top: r.top, width: r.width, height: Math.max(r.height, 6) };
            if (drop.how === 'colBefore' || drop.how === 'colAfter') {
                box.left = drop.how === 'colBefore' ? r.left - 3 : r.right - 3;
                box.width = 6;
            } else if (drop.how === 'left' || drop.how === 'right') {
                if (drop.how === 'right') box.left = r.right - r.width * 0.25;
                box.width = r.width * 0.25;
                area = true;
            } else if (!area) {
                box.top = drop.how === 'before' ? r.top - 5 : r.bottom;
                box.height = 5;
            }
            dropMark.className = 'hk-drop' + (area ? ' hk-area' : '');
            dropMark.style.cssText = 'display:block;left:' + box.left + 'px;top:' + box.top + 'px;width:' + box.width + 'px;height:' + box.height + 'px';
            dropMark.innerHTML = '<span></span>';
            dropMark.firstChild.textContent = (drag.copy ? 'Copy: ' : '') + HINTS[drop.how];
        }

        function dragMove(e) {
            e.stopImmediatePropagation(); // TinyMCE has its own drag for pictures with a caption
            if (!e.buttons) { endDrag(false); return; }
            drag.copy = e.ctrlKey;
            dragTo(e.clientX, e.clientY);
        }
        // x, y: inside the editor frame
        function dragTo(x, y) {
            drag.x = x;
            drag.y = y;
            var ghostNode = drag.img ? ghost : ghostName;
            if (!drag.on) {
                if (Math.hypot(x - drag.startX, y - drag.startY) < 6) return;
                drag.on = true;
                hide(true);
                placeFrame();
                if (drag.img) ghost.src = drag.img.src; else ghostName.textContent = drag.name;
                ghostNode.style.display = 'block';
                drag.timer = setInterval(function () {
                    // Near the top or bottom edge the page scrolls by itself
                    var f = frameRect();
                    var up = drag.y - (f.visibleTop - f.top), down = (f.visibleBottom - f.top) - drag.y;
                    var step = up < 50 ? -14 : down < 50 ? 14 : 0;
                    if (!step) return;
                    win.scrollBy({ top: step, behavior: 'instant' });
                    drag.drop = findDrop(drag.x, Math.max(1, Math.min(drag.y, win.innerHeight - 1)));
                    markDrop(drag.drop);
                }, 30);
            }
            var f = frameRect();
            ghostNode.style.left = f.left + x + 14 + 'px';
            ghostNode.style.top = f.top + y + 14 + 'px';
            drag.drop = findDrop(x, y);
            markDrop(drag.drop);
        }

        function endDrag(commit) {
            var d = drag;
            drag = null;
            if (!d) return;
            clearInterval(d.timer);
            ghost.style.display = ghostName.style.display = dropMark.style.display = 'none';
            if (shield) shield.remove();
            shield = null;
            if (!commit || !d.on || !d.drop) return;
            if (!d.img) { moveUnit(d.box, d.drop, d.copy); return; }
            if (!d.copy) { moveImage(d.img, d.drop); return; }
            change(function () {
                var copy = copyOf(d.box);
                dom.insertAfter(copy, d.box);
                moveImage(copy.nodeName === 'IMG' ? copy : copy.querySelector('img'), d.drop);
            });
        }

        /** Dragging by the name label: the mouse is outside the editor frame, so this page follows it */
        function startLabelDrag(e, info, name) {
            var f = frameRect();
            var image = info.kind === 'image';
            drag = { img: image ? info.el : null, box: info.unit, kind: info.kind, name: name, startX: e.clientX - f.left, startY: e.clientY - f.top, on: false, drop: null };
            followMouse();
        }
        /** "Move to" and "Copy to": the part hangs on the mouse until the next click */
        function pickUp(e, info, copy) {
            var f = frameRect();
            drag = { img: null, box: info.unit, kind: info.kind, name: (copy ? 'Copy: ' : '') + LABELS[info.kind] + ' – click a place, Esc to cancel', startX: -99, startY: -99, on: false, drop: null, copy: copy, held: true };
            followMouse();
            dragTo(e.clientX - f.left, e.clientY - f.top);
        }
        function followMouse() {
            shield = make('div', 'hk-shield', document.body);
            function follow(m) {
                if (!drag) return;
                if (!drag.held) {
                    if (!m.buttons) { endDrag(false); return; }
                    drag.copy = m.ctrlKey;
                }
                var now = frameRect();
                dragTo(m.clientX - now.left, m.clientY - now.top);
            }
            shield.addEventListener('mousemove', follow);
            shield.addEventListener('mouseup', function (m) {
                if (drag && !drag.held) drag.copy = m.ctrlKey;
                endDrag(true);
            });
            shield.addEventListener('wheel', function (w) {
                w.preventDefault();
                win.scrollBy({ top: w.deltaY, behavior: 'instant' });
                follow(w);
            }, { passive: false });
        }

        function moveUnit(unit, drop, copy) {
            var moved;
            change(function () {
                var wasColumn = isColumn(unit);
                var from = copy ? null : unit.parentNode;
                if (copy) unit = copyOf(unit);
                var column = wasColumn ? unit : null;
                var target = drop.el;
                if (drop.how === 'colBefore' || drop.how === 'colAfter') {
                    var row = target.parentNode;
                    var old = columnsOf(row);
                    var oneLine = sum(old) === 12 && old.length < 4;
                    moved = column;
                    if (!column) {
                        moved = dom.create('div', { 'class': target.className });
                        moved.appendChild(unit);
                    }
                    if (from !== row) setSpan(editor, moved, spanOf(target));
                    if (drop.how === 'colBefore') row.insertBefore(moved, target); else dom.insertAfter(moved, target);
                    if (from !== row && oneLine) columnsOf(row).forEach(function (c) { setSpan(editor, c, equalSpan(old.length + 1)); });
                } else {
                    // Only the card goes into the new place, not the column it was in
                    var parts = column ? Array.from(column.childNodes) : [unit];
                    moved = column ? column.firstElementChild || column : unit;
                    var host = drop.how === 'into' ? target : target.parentNode;
                    var next = drop.how === 'into' ? null : drop.how === 'before' ? target : target.nextSibling;
                    parts.forEach(function (part) { host.insertBefore(part, next); });
                    if (column) dom.remove(column);
                    if (isColumn(host)) {
                        Array.from(host.children).forEach(function (c) {
                            if (c.nodeName === 'P' && c.textContent === 'Write your text here.' && parts.indexOf(c) < 0) dom.remove(c); // sample text
                        });
                        var all = Array.from(host.children);
                        all.forEach(function (c, i) {
                            // Full-height cards below each other would not fit in the column
                            if (all.length > 1) c.classList.remove('h-100');
                            if (i < all.length - 1 && c.nodeName === 'DIV' && looksLikeCard(c)) c.classList.add('mb-4');
                        });
                    }
                }
                if (!from) return;
                if (from !== body && isColumn(from) && !from.children.length && !from.textContent.trim()) {
                    var fromRow = from.parentNode;
                    dom.remove(from);
                    from = fromRow;
                }
                if (body.contains(from)) tidy(from);
            });
            keepUntil = Date.now() + 300;
            moved.scrollIntoView({ block: 'nearest', behavior: 'instant' });
            editor.focus();
            var info = classify(moved);
            if (info) show(isBox(info) ? null : info, isBox(info) ? info : null);
        }

        function moveImage(img, drop) {
            change(function () {
                if (drop.how === 'swap') {
                    // Only the pictures change places: both spots keep their size and shape
                    ['src', 'srcset', 'alt', 'title', 'data-mobile-src'].forEach(function (name) {
                        var a = dom.getAttrib(img, name), b = dom.getAttrib(drop.el, name);
                        dom.setAttrib(img, name, b || (name === 'alt' ? '' : null));
                        dom.setAttrib(drop.el, name, a || (name === 'alt' ? '' : null));
                    });
                    return;
                }
                var box = imageBox(editor, img);
                var mover = box;
                var link = dom.getParent(box, 'a');
                if (link && onlyImage(link)) mover = link; // keep the link of the picture
                var from = mover.parentNode;
                var side = drop.how === 'left' || drop.how === 'right';
                var target = drop.el;

                if (side && target.nodeName === 'P') {
                    target.insertBefore(mover, target.firstChild);
                } else if (!(target === from && onlyImage(target))) {
                    var holder = mover.nodeName === 'FIGURE' ? mover : dom.create('p');
                    if (drop.how === 'into') {
                        if (dom.isEmpty(target)) dom.setHTML(target, '');
                        target.appendChild(holder);
                    } else if (drop.how === 'after') dom.insertAfter(holder, target);
                    else target.parentNode.insertBefore(holder, target);
                    if (holder !== mover) holder.appendChild(mover);
                }
                if (from !== mover.parentNode) tidy(from);

                if (side) {
                    place(editor, img, drop.how);
                    var width = box.style.width;
                    if (!width || /%$/.test(width) && parseFloat(width) > 60) setWidth(editor, img, PLACES[drop.how].width);
                } else if (/^(left|right)$/.test(win.getComputedStyle(box).cssFloat)) {
                    place(editor, img, 'center');
                }
            });
            editor.focus();
            editor.selection.select(img);
            editor.nodeChanged();
        }

        // ── Events ────────────────────────────────────────────────────────────

        win.addEventListener('mousemove', onMove, true);
        win.addEventListener('mousedown', function (e) {
            if (panel) closePanel();
            var img = e.target;
            if (e.button === 0 && img.nodeName === 'IMG' && body.contains(img) && !img.hasAttribute('data-mce-object') && !editor.mode.isReadOnly()) {
                drag = { img: img, box: imageBox(editor, img), startX: e.clientX, startY: e.clientY, on: false, drop: null };
            }
            hide(true);
        }, true);
        win.addEventListener('mouseup', function () { endDrag(true); }, true);
        window.addEventListener('mouseup', function () { endDrag(false); });
        win.addEventListener('dragstart', function (e) {
            if (drag) { e.preventDefault(); e.stopImmediatePropagation(); }
        }, true);
        function onKey(e) {
            if (e.key === 'Escape' && drag) { e.preventDefault(); e.stopImmediatePropagation(); endDrag(false); return; }
            hide(true);
        }
        win.addEventListener('keydown', onKey, true);
        win.addEventListener('scroll', onScroll, true);
        doc.documentElement.addEventListener('mouseleave', function () { if (!panel) hide(); });

        function outerScroll(e) {
            if (panel && e.target && panel.contains(e.target)) return;
            onScroll();
        }
        function outerKey(e) { if (e.key === 'Escape' && drag) endDrag(false); }
        document.addEventListener('keydown', outerKey, true);
        function outerDown(e) {
            if (panel && !panel.contains(e.target) && !bar.contains(e.target) && !boxBar.contains(e.target) && !partBar.contains(e.target)) { closePanel(); hide(true); }
        }
        window.addEventListener('scroll', outerScroll, true);
        window.addEventListener('resize', outerScroll);
        document.addEventListener('mousedown', outerDown, true);
        [bar, boxBar, partBar].forEach(function (node) {
            node.addEventListener('mouseenter', function () { clearTimeout(hideTimer); clearTimeout(showTimer); pending = null; });
            node.addEventListener('mouseleave', function () { if (!panel) hide(); });
            node.addEventListener('mousedown', function (e) { e.preventDefault(); }); // keeps the cursor in the editor
        });
        editor.hoverkit = { mobileImage: mobileImage };
        editor.on('undo redo SetContent', function () { if (!panel) hide(true); });
        editor.on('remove', function () {
            closePanel();
            [frame, bar, boxBar, partBar, ghost, ghostName].forEach(function (node) { node.remove(); });
            window.removeEventListener('scroll', outerScroll, true);
            window.removeEventListener('resize', outerScroll);
            document.removeEventListener('mousedown', outerDown, true);
            document.removeEventListener('keydown', outerKey, true);
        });
    }

    // Text copied from Word brings hidden formatting that breaks the page design
    function cleanWord(html) {
        if (!/class="?Mso|mso-|<o:p>|urn:schemas-microsoft-com/i.test(html)) return html;
        return html.replace(/<!--[\s\S]*?-->/g, '').replace(/<\/?(o|w|v|m):[^>]*>/gi, '')
            .replace(/\sclass="?Mso[^"\s>]*"?/gi, '')
            .replace(/\sstyle="([^"]*)"/gi, function (all, css) {
                var kept = css.split(';').filter(function (rule) {
                    return /^\s*(text-align|font-weight|font-style|text-decoration|color|width)\s*:/i.test(rule);
                });
                return kept.length ? ' style="' + kept.join(';') + '"' : '';
            });
    }

    // ── TinyMCE plugin ────────────────────────────────────────────────────────

    function plugin(editor) {
        editor.options.register('hoverkit', { processor: 'object', default: {} });
        addImageTools(editor);
        editor.on('init', function () { attach(editor); });
        return {
            getMetadata: function () {
                return { name: 'HoverKit', url: 'https://github.com/MrPawanMall/tinymce-hoverkit' };
            }
        };
    }

    // ── Complete editor ───────────────────────────────────────────────────────

    function templates() {
        var text = '<h3>Heading</h3><p>Write your text here.</p>';
        var after = '<p>&nbsp;</p>';
        function card(icon) {
            return '<div class="col-md-4 mb-4"><div class="card h-100 p-4"><p><i class="bx ' + icon + '" style="font-size: 40px; color: #4f46e5;"></i></p>' + text + '</div></div>';
        }
        return [
            { title: 'Three cards', description: 'Icon, heading and text', content: '<div class="row">' + card('bxs-star') + card('bxs-rocket') + card('bxs-heart') + '</div>' + after },
            { title: 'Two text columns', description: 'Two columns', content: '<div class="row"><div class="col-md-6">' + text + '</div><div class="col-md-6">' + text + '</div></div>' + after },
            { title: 'Button', description: 'A button with a link', content: '<p><a class="btn btn-primary" href="#">Button text</a></p>' },
            { title: 'Notice box', description: 'Highlighted message', content: '<div class="alert alert-info"><strong>Notice:</strong> Write your message here.</div>' + after }
        ];
    }

    /**
     * Creates a complete editor on every matching element.
     *
     * options: all "hoverkit" options, and
     *   height, placeholder
     *   contentCss  style sheets of your website, so that the editor looks like the published page
     *   onChange    function (html, editor)
     *   tinymce     any TinyMCE option; replaces the one set here
     * Returns a Promise with the list of editors.
     */
    function init(target, options) {
        options = options || {};
        var elements = typeof target === 'string' ? Array.from(document.querySelectorAll(target)) : [].concat(target);
        var own = {};
        Object.keys(DEFAULTS).forEach(function (key) { if (options[key] != null) own[key] = options[key]; });
        var icons = own.iconCss || DEFAULTS.iconCss;
        var extra = options.tinymce || {};

        return Promise.all(elements.map(function (element) {
            var config = Object.assign({
                target: element,
                base_url: BASE.replace(/src\/$/, '') + 'vendor/tinymce',
                suffix: '.min',
                promotion: false,
                branding: false,
                height: options.height || 600,
                placeholder: options.placeholder || '',
                menubar: 'file edit view insert format tools table help',
                plugins: 'hoverkit accordion advlist anchor autolink charmap code directionality emoticons fullscreen help image insertdatetime link lists media nonbreaking pagebreak preview quickbars searchreplace table template visualblocks visualchars wordcount',
                toolbar: [
                    'hkleft hkcenter hkright hkfull | hkcolumns image media table template | undo redo | fullscreen preview code',
                    'blocks fontfamily fontsize | bold italic underline strikethrough forecolor backcolor removeformat | alignleft aligncenter alignright alignjustify lineheight | bullist numlist outdent indent | link blockquote hr | charmap emoticons accordion | searchreplace'
                ],
                toolbar_mode: 'wrap',
                quickbars_selection_toolbar: 'fontfamily fontsize | bold italic underline strikethrough | forecolor backcolor | blocks | alignleft aligncenter alignright | quicklink removeformat',
                quickbars_insert_toolbar: false,
                quickbars_image_toolbar: false,
                contextmenu: false, // keeps the browser's own right-click menu with spelling suggestions
                browser_spellcheck: true,
                font_size_formats: '10px 12px 14px 15px 16px 18px 20px 24px 28px 32px 36px 48px 60px',
                templates: templates(),
                table_toolbar: '', // the hover options of a table do the same
                table_class_list: [{ title: 'Plain', value: '' }, { title: 'Bordered', value: 'table table-bordered' }, { title: 'Striped', value: 'table table-striped table-bordered' }],
                table_default_attributes: { 'class': 'table table-bordered' },

                // Keeps the HTML of designed pages as it is. TinyMCE still removes scripts,
                // but always clean the HTML on your server as well.
                valid_elements: '*[*]',
                extended_valid_elements: 'i[*],span[*]',
                valid_children: '+body[style],+a[div|p|h1|h2|h3|h4|h5|h6|ul|img|section]',
                verify_html: false,
                convert_urls: false,
                entity_encoding: 'raw',

                image_advtab: true,
                image_caption: true,
                image_title: true,
                images_file_types: 'jpg,jpeg,png,gif,webp,avif',
                automatic_uploads: true,
                paste_data_images: true,
                paste_preprocess: function (plugin, args) { args.content = cleanWord(args.content); },

                body_class: 'hoverkit-content',
                content_css: (options.contentCss ? [].concat(options.contentCss) : [CDN + 'bootstrap@5.3.3/dist/css/bootstrap.min.css'])
                    .concat(icons, BASE + 'hoverkit-content.css'),
                content_style: 'body{padding:44px 16px 16px;height:auto;overflow-x:hidden}img[data-mobile-src]{outline:3px dashed #0ea5e9;outline-offset:-3px}.row>[class*="col"]{outline:1px dashed #cbd5e1}'
            }, extra, { hoverkit: own });

            var editorOf;
            if (!extra.images_upload_handler && (own.upload || own.uploadUrl)) {
                config.images_upload_handler = function (blobInfo) {
                    return upload(editorOf, blobInfo.blob(), blobInfo.filename()).catch(function (message) {
                        return Promise.reject({ message: typeof message === 'string' ? message : 'Upload failed.', remove: true });
                    });
                };
            }
            if (!extra.file_picker_callback) {
                config.file_picker_types = 'image';
                config.file_picker_callback = function (callback) {
                    pickAndUpload(editorOf, function (url) { callback(url, { alt: '' }); });
                };
            }
            config.setup = function (editor) {
                editorOf = editor;
                editor.on('change input undo redo', function () {
                    editor.save(); // keeps the <textarea> up to date for normal forms
                    if (options.onChange) options.onChange(editor.getContent(), editor);
                });
                if (extra.setup) extra.setup(editor);
            };
            return window.tinymce.init(config).then(function (list) { return list[0]; });
        }));
    }

    window.HoverKit = { version: '1.0.0', init: init, insertRow: insertRow, defaults: DEFAULTS };
    if (window.tinymce) window.tinymce.PluginManager.add('hoverkit', plugin);
    else console.error('HoverKit: load tinymce.min.js before hoverkit.js');
}());
