import test from 'node:test';
import assert from 'node:assert/strict';
import { rebaseTexturePath, sameTexturePath, isLevelRelative, textureUrl, textureKey, textureNameFor } from '../app/paths.mjs';

test('relative texture paths move from one level folder to another', () => {
  assert.equal(rebaseTexturePath('textures/a.png', '/game/levels', '/game/levels/sub'), '../textures/a.png');
  assert.equal(rebaseTexturePath('../textures/a.png', '/game/levels/sub', '/game'), 'levels/textures/a.png');
  assert.equal(rebaseTexturePath('./a.png', '/x', '/y/z'), '../../x/a.png');
  assert.equal(rebaseTexturePath('a.png', '/game', '/game/a.png'), '../a.png');
});

test('Windows folders: backslashes, drive letters and folder names ignore case; output uses forward slashes', () => {
  assert.equal(rebaseTexturePath('textures\\a.png', 'C:\\Game\\Levels', 'c:\\game\\levels\\more'), '../textures/a.png');
  assert.equal(rebaseTexturePath('a.png', 'C:\\game', 'D:\\game'), 'a.png');
  assert.equal(rebaseTexturePath('a.png', '\\\\server\\share\\one', '\\\\server\\share\\two'), '../one/a.png');
});

test('package paths, URLs, absolute paths, the same folder and missing folders are left alone', () => {
  for (const file of ['pkg:/images/a.png', 'http://host/a.png', 'tmp:/a.png', '/abs/a.png', 'C:\\abs\\a.png', 'C:/abs/a.png']) {
    assert.equal(isLevelRelative(file), false, file);
    assert.equal(rebaseTexturePath(file, '/a', '/b'), file);
  }
  assert.equal(rebaseTexturePath('./a.png', '/game/levels', '/game/levels/'), './a.png');
  assert.equal(rebaseTexturePath('a.png', null, '/b'), 'a.png');
  assert.equal(rebaseTexturePath('a.png', '/a', undefined), 'a.png');
  assert.equal(rebaseTexturePath('a.png', 'relative/dir', '/b'), 'a.png');
});

test('the same texture path spelt two ways', () => {
  assert.ok(sameTexturePath('./textures/a.png', 'textures/a.png'));
  assert.ok(sameTexturePath('x/../textures\\a.png', 'textures/a.png'));
  assert.ok(sameTexturePath('pkg:/a.png', 'pkg:/a.png'));
  assert.ok(!sameTexturePath('../a.png', 'a.png'));
  assert.ok(!sameTexturePath('pkg:/a.png', 'a.png'));
});

test('texture URLs: relative to the level, ignoring a name\'s case; none for pkg:/ or a missing name', () => {
  const data = { textures: { Wall: '../textures/a b.png', pack: 'pkg:/a.png' } };
  const level = 'http://localhost:8090/files/levels/x.rooms.json';
  assert.equal(textureUrl(data, 'wall', level), 'http://localhost:8090/files/textures/a%20b.png');
  assert.equal(textureUrl(data, 'pack', level), null);
  assert.equal(textureUrl(data, 'gone', level), null);
  assert.equal(textureUrl(data, undefined, level), null);
});

test('a texture is named after its image, clear of names in use', () => {
  assert.equal(textureNameFor('../textures/Brick.png', []), 'Brick');
  assert.equal(textureNameFor('../textures/Brick.png', ['brick', 'Brick 2']), 'Brick 3');
});

test('a texture name finds the level\'s key whatever its case, and a textures that isn\'t an object has none', () => {
  const data = { textures: { brick: 'a.png', Stone: 'b.png' } };
  assert.equal(textureKey(data, 'Brick'), 'brick');
  assert.equal(textureKey(data, 'stone'), 'Stone');
  assert.equal(textureKey(data, 'gone'), undefined);
  assert.equal(textureKey({ textures: 'textures/' }, 'wall'), undefined);
  assert.equal(textureUrl({ textures: 'textures/' }, 'wall', 'http://localhost/x.json'), null);
});
