# Third-party licenses

This file lists third-party code vendored/ported into this engine's own source
(as opposed to a ROPM/npm dependency, which carries its own license alongside
its package). Each entry lists what was used and where it now lives.

## QR code generator (`src/source/utils/qrcode/`)

`BGE.QrCode`'s encoding algorithm is ported to plain BrighterScript from
[QR-Code-generator-brightscript](https://github.com/paramount-engineering/QR-Code-generator-brightscript)
(Copyright (c) 2022 Paramount, MIT license), itself a BrightScript port of
[Project Nayuki's QR Code generator library](https://www.nayuki.io/page/qr-code-generator-library)
(Copyright (c) Project Nayuki, MIT license). Both original licenses:

```
MIT License

Copyright (c) 2022 Paramount

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

The BrightScript port additionally carries: "QR Code generator library
(Brightscript) - Copyright (c) Kevin Hoos" alongside the same MIT terms above.

## Montserrat (`src/source/engine/splash/images/bge_title_*.webp`)

The splash screen's title art is rendered from the
[Montserrat](https://github.com/JulietaUla/Montserrat) font (Copyright 2024 The Montserrat.Git
Project Authors, SIL Open Font License 1.1). The font itself isn't included; its license is in
`tools/splash/Montserrat-OFL.txt` alongside the script that renders the art.

## BrightScript syntax grammar (`tools/docs/brightscript.tmLanguage.json`)

The docs site highlights BrightScript/BrighterScript code blocks with the TextMate grammar from
[vscode-brightscript-language](https://github.com/rokucommunity/vscode-brightscript-language)
v3.0.1, copied unchanged. It's only used to build the docs site, not shipped in the engine. Its license:

```
The MIT License (MIT)

Copyright (c) 2017 Bronley Plumb

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
