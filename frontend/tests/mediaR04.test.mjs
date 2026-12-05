import test from 'node:test';
import assert from 'node:assert/strict';
import {validateMediaFile} from '../src/utils/mediaValidation.js';
test('R04: size error includes actual and maximum', () => {
  const file = {name:'tour.mp4', type:'video/mp4', size:50*1048576};
  assert.equal(validateMediaFile(file,'video',50*1048576), true);
  assert.throws(() => validateMediaFile({...file,size:51*1048576},'video',50*1048576), /51.00 MB exceeds the 50 MB/);
});
