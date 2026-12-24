// What's on a view, as a picture file.
export async function shotOf(view: any, width: number, height: number) {
  const { captureRef } = require('react-native-view-shot');
  const file: string = await captureRef(view, { format: 'jpg', quality: 0.93, result: 'tmpfile', width, height });
  return /^(file|data|blob):/.test(file) ? file : 'file://' + file;
}
