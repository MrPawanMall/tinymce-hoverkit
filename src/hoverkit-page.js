/*!
 * HoverKit for TinyMCE: shows the "Mobile image" on phones.
 * Load it at the end of the published page. Without it, phones show the desktop picture.
 *
 * <img src="wide.jpg" data-mobile-src="tall.jpg"> becomes
 * <picture><source media="(max-width: 575.98px)" srcset="tall.jpg"><img src="wide.jpg"></picture>
 */
(function () {
    'use strict';
    document.querySelectorAll('.hoverkit-content img[data-mobile-src]').forEach(function (img) {
        if (img.parentNode.nodeName === 'PICTURE') return;
        var picture = document.createElement('picture');
        var source = document.createElement('source');
        picture.style.display = 'contents'; // the picture keeps its place and size
        source.media = '(max-width: 575.98px)';
        source.srcset = img.getAttribute('data-mobile-src');
        img.parentNode.insertBefore(picture, img);
        picture.appendChild(source);
        picture.appendChild(img);
    });
}());
