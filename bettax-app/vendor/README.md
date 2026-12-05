# vendor/

Optional third-party files shipped with the app so they work offline.

## xlsx.full.min.js (Excel import)

Excel (.xlsx/.xls) import uses SheetJS Community Edition. Without this file the app loads it from the SheetJS CDN
when you first import a spreadsheet (so Excel import needs a connection the first time). To bundle it:

1. Download <https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js>
2. Save it in this folder as `xlsx.full.min.js`
3. Redeploy. The service worker caches it automatically.

SheetJS Community Edition is licensed under the Apache License 2.0; keep its license header in the file.
CSV import does not need this library.
