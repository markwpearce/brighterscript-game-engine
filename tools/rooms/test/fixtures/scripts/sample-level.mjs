export default ({ room, object }) => {
  room('hall', [0, 0, 4, -4], { floor: 0, ceiling: 3 });
  object('spawn', { x: 1, y: 0, z: -1 });
  return { textures: {} };
};
