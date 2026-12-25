// Scripts for osascript -l JavaScript. They run on the Mac only; the tests run them against stand-ins for ObjC and $.

/**
 * Reads the words in pictures with the Vision framework. argv: picture paths.
 * Prints one JSON line at once for every picture, so progress shows and stopping loses nothing:
 *   {"langs":[...]} first, then {"path":..., "text":...} or {"path":..., "error":...}
 */
export const READ_TEXT = `
ObjC.import('Foundation'); ObjC.import('Vision');
function put(o) {
  var s = $(JSON.stringify(o) + '\\n');
  $.NSFileHandle.fileHandleWithStandardOutput.writeData(s.dataUsingEncoding(4));
}
function languages() {
  var have = [];
  try { have = ObjC.deepUnwrap($.VNRecognizeTextRequest.alloc.init.supportedRecognitionLanguagesAndReturnError(null)) || []; } catch (e) {}
  var want = have.indexOf('bg-BG') >= 0 ? ['bg-BG', 'en-US'] : ['ru-RU', 'uk-UA', 'en-US'];
  return want.filter(function (l) { return l === 'en-US' || have.indexOf(l) >= 0; });
}
function read(path, langs) {
  var request = $.VNRecognizeTextRequest.alloc.init;
  request.recognitionLevel = 0;
  request.usesLanguageCorrection = true;
  request.recognitionLanguages = $(langs);
  var handler = $.VNImageRequestHandler.alloc.initWithURLOptions($.NSURL.fileURLWithPath(path), $({}));
  if (!handler.performRequestsError($([request]), null)) throw new Error('The picture could not be read.');
  var found = request.results, lines = [];
  for (var i = 0; i < found.count; i++) {
    var best = found.objectAtIndex(i).topCandidates(1);
    if (best.count > 0) lines.push(ObjC.unwrap(best.objectAtIndex(0).string));
  }
  return lines.join('\\n');
}
function run(argv) {
  var langs = languages();
  put({ langs: langs });
  argv.forEach(function (path) {
    try { put({ path: path, text: read(path, langs) }); }
    catch (e) { put({ path: path, error: String(e && e.message || e) }); }
  });
}
`;

/** Lets the person choose a folder. Prints its path; exits with -128 when cancelled. */
export const CHOOSE_FOLDER = `
function run(argv) {
  var app = Application.currentApplication();
  app.includeStandardAdditions = true;
  return app.chooseFolder({ withPrompt: argv[0] }).toString();
}
`;
