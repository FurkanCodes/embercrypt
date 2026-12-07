/** The Sanctum: foundries and fire temples, over a sea of lava. `l` is lava you can cross at a price, so every way has a bridge. */
export function sanctum(piece) {
  const out = [];
  // Start: a broken quay of black stone.
  {
    const p = piece('The Ash Landing', 'start', 40, 30, 201, { start: [15, 23] });
    p.poly([[8, 27], [6, 20], [11, 15], [9, 9], [17, 5], [23, 9], [31, 6], [36, 12], [32, 18], [26, 19], [24, 26], [16, 28]]);
    p.socket('n', 29, 1, 29, 8).socket('w', 1, 13, 11, 13).socket('e', 38, 14, 33, 13).nibble(240);
    p.walls(8, 36, 4, 12, 3);
    p.line([[15, 26], [17, 19], [23, 13], [30, 10], [30, 3]], 2.4, ',', '.').line([[13, 5], [17, 12], [9, 17]], 2.6, 'l', '.').line([[11, 14], [19, 12]], 2.8, '=', 'l').crack(50);
    p.put([['pyre_brazier', 12, 22], ['pyre_brazier', 19, 24], ['obelisk', 20, 17], ['obsidian_spire', 9, 22], ['slag_heap', 11, 25], ['chain_post', 22, 22], ['lava_cracks', 17, 25], ['skulls', 10, 20], ['iron_cage', 24, 17], ['anvil', 26, 10], ['weapon_rack', 22, 11], ['slag_heap', 33, 14], ['obsidian_spire', 30, 16], ['cult_banner', 27, 6], ['torch', 12, 24], ['torch', 20, 21], ['torch', 27, 12], ['urn', 34, 11], ['urn', 33, 10], ['crate', 24, 12], ['barrel', 21, 14]]);
    p.pack([29, 13, 2]);
    out.push(p.done());
  }
  // Forge halls with channels of molten iron between them.
  {
    const p = piece('The Broken Foundry', 'path', 56, 42, 202);
    p.poly([[5, 37], [3, 26], [8, 21], [5, 9], [18, 5], [30, 8], [37, 4], [51, 8], [53, 20], [48, 25], [51, 36], [39, 39], [30, 35], [17, 40]]);
    p.poly([[18, 22], [25, 18], [29, 22], [24, 27], [19, 27]], '~').poly([[38, 27], [43, 25], [45, 30], [40, 32]], '~');
    p.socket('s', 13, 40, 13, 36).socket('w', 1, 14, 8, 14).socket('n', 41, 1, 42, 8).socket('e', 54, 15, 49, 15).socket('e', 54, 33, 46, 33).nibble(460);
    p.walls(4, 30, 4, 12, 3).walls(35, 53, 3, 13, 3);
    p.line([[29, 6], [32, 18], [34, 38]], 3.6, 'l', '.').line([[3, 27], [14, 28], [19, 38]], 3, 'l', '.').line([[5, 10], [12, 18], [18, 22]], 2.6, 'l', '.');
    p.line([[5, 14.5], [12, 14.5]], 3, '=', 'l').line([[26, 14], [37, 13]], 3, '=', 'l').line([[28, 29], [38, 24]], 3, '=', 'l').line([[10, 33], [13, 23]], 3, '=', 'l').line([[10, 19], [17, 14]], 3, '=', 'l');
    p.line([[13, 40], [11, 32], [13, 22], [26, 15], [38, 13], [49, 15]], 2.2, ',', '.').line([[42, 2], [43, 13], [36, 25], [46, 33]], 2.2, ',', '.').disc(44, 14, 3.4, '*', '.,').disc(21, 11, 3, ':', '.').crack(110);
    for (const [c, r] of [[24, 30], [40, 18], [18, 16]]) p.set(c, r, '^');
    p.columns([16, 9], [25, 9], [40, 9], [47, 9], [26, 32], [45, 22]);
    p.put([['forge', 19, 8], ['anvil', 20, 11], ['bellows', 22, 9], ['weapon_rack', 22, 12], ['crucible', 18, 11], ['forge', 43, 7], ['anvil', 42, 10], ['anvil', 46, 11], ['crucible', 49, 11], ['slag_heap', 50, 13], ['slag_heap', 8, 12], ['bellows', 11, 9], ['weapon_rack', 8, 9], ['forge', 8, 24], ['anvil', 8, 30], ['crucible', 6, 34], ['slag_heap', 9, 36], ['iron_cage', 22, 34], ['chain_post', 25, 35], ['iron_cage', 28, 34], ['lava_cracks', 22, 31], ['skulls', 24, 33], ['weapon_rack', 41, 35], ['anvil', 44, 36], ['slag_heap', 48, 34], ['pyre_brazier', 38, 16], ['pyre_brazier', 47, 18], ['obsidian_spire', 49, 21], ['lava_cracks', 40, 22], ['slag_heap', 37, 34], ['furnace_grate', 14, 5], ['furnace_grate', 23, 5], ['lava_fall', 29, 6], ['chains', 40, 4], ['torch', 11, 35], ['torch', 14, 20], ['torch', 24, 13], ['torch', 40, 12], ['torch', 37, 23], ['torch', 23, 29], ['barrel', 20, 14], ['barrel', 39, 30], ['barrel', 47, 27], ['crate', 10, 11], ['crate', 42, 36], ['urn', 50, 10], ['urn', 5, 32], ['crate', 24, 10]]);
    p.pack([19, 13, 4], [8, 33, 2], [43, 13, 4], [25, 31, 4], [43, 35, 3]);
    out.push(p.done());
  }
  // Prisoners' platforms hung between long, narrow spans.
  {
    const p = piece('The Chained Span', 'path', 54, 46, 203);
    p.poly([[4, 42], [3, 33], [9, 29], [17, 32], [19, 39], [12, 44]]).poly([[20, 27], [21, 19], [29, 17], [34, 22], [32, 29], [25, 31]]).poly([[36, 15], [35, 6], [42, 3], [50, 6], [50, 14], [43, 18]]).poly([[4, 19], [6, 10], [14, 8], [18, 14], [14, 21], [8, 22]]).poly([[37, 38], [38, 30], [46, 28], [50, 33], [47, 40], [41, 42]]);
    p.socket('s', 9, 44, 10, 39).socket('w', 1, 15, 7, 15).socket('n', 43, 1, 43, 7).socket('e', 52, 10, 46, 10).socket('e', 52, 34, 46, 34).nibble(380);
    p.walls(3, 19, 7, 12, 3).walls(34, 51, 2, 8, 3).walls(3, 18, 28, 34, 2).walls(19, 34, 16, 20, 1);
    for (const line of [[[15, 34], [22, 28]], [[31, 20], [38, 14]], [[10, 30], [10, 20]], [[16, 15], [22, 20]], [[31, 27], [40, 33]], [[45, 30], [44, 16]]]) p.line(line, 2.8, '=', '~#');
    p.disc(26, 24, 3.6, ',', '.').disc(43, 10, 3.6, '*', '.').line([[6, 36], [14, 40]], 2.4, 'l', '.').line([[38, 36], [44, 41]], 2.4, 'l', '.').disc(8, 13, 2.2, 'l', '.').crack(90);
    for (const [c, r] of [[26, 21], [26, 27]]) p.set(c, r, '^');
    p.put([['chain_post', 14, 32], ['chain_post', 17, 35], ['iron_cage', 8, 33], ['iron_cage', 12, 34], ['skulls', 10, 34], ['slag_heap', 5, 39], ['pyre_brazier', 13, 37], ['chain_post', 22, 21], ['chain_post', 31, 23], ['chain_post', 23, 29], ['iron_cage', 27, 19], ['obelisk', 26, 24], ['skulls', 28, 28], ['idol', 42, 7], ['pyre_brazier', 40, 9], ['pyre_brazier', 46, 9], ['chain_post', 38, 12], ['chain_post', 45, 15], ['obsidian_spire', 48, 7], ['skulls', 45, 12], ['iron_cage', 12, 11], ['iron_cage', 15, 13], ['lava_cracks', 11, 16], ['chain_post', 13, 18], ['slag_heap', 7, 18], ['weapon_rack', 41, 31], ['anvil', 44, 33], ['iron_cage', 47, 36], ['chain_post', 41, 34], ['obsidian_spire', 48, 33], ['cult_banner', 41, 3], ['torch', 14, 35], ['torch', 24, 26], ['torch', 30, 21], ['torch', 41, 13], ['torch', 11, 18], ['torch', 43, 35], ['barrel', 28, 26], ['barrel', 9, 38], ['barrel', 47, 12], ['urn', 14, 10], ['urn', 48, 9], ['crate', 43, 38], ['crate', 44, 37], ['urn', 6, 34]]);
    p.pack([11, 37, 3], [27, 22, 4], [43, 12, 4], [12, 15, 3], [44, 36, 3]);
    out.push(p.done());
  }
  // Temple terraces stepping up a slant, each with its own idol.
  {
    const p = piece('The Cult Terraces', 'path', 56, 44, 204);
    p.poly([[4, 40], [4, 31], [12, 29], [13, 21], [22, 19], [24, 11], [34, 9], [36, 4], [51, 4], [52, 15], [44, 18], [43, 26], [34, 28], [32, 36], [20, 37], [18, 42]]);
    p.poly([[20, 27], [25, 25], [27, 29], [22, 31]], '~').poly([[34, 15], [38, 13], [40, 17], [35, 19]], '~').poly([[38, 35], [46, 30], [51, 35], [46, 41], [39, 40]]);
    p.socket('s', 11, 42, 11, 38).socket('w', 2, 34, 8, 34).socket('n', 45, 1, 45, 6).socket('e', 54, 10, 49, 10).socket('e', 54, 36, 47, 36).socket('w', 8, 24, 16, 24).nibble(420);
    p.walls(3, 23, 10, 32, 2).walls(23, 35, 3, 13, 3).walls(35, 52, 3, 8, 3).walls(37, 51, 29, 35, 1);
    p.line([[31, 33], [40, 36]], 2.8, '=', '~#');
    for (const [x, y] of [[11, 35], [21, 23], [32, 14], [45, 10]]) p.poly([[x - 5, y - 3], [x + 5, y - 3], [x + 5, y + 4], [x - 5, y + 4]], '*', '.');
    p.line([[14, 20], [17, 28], [30, 37]], 2.4, 'l', '.').line([[25, 9], [29, 20], [42, 27]], 2.4, 'l', '.');
    p.line([[13, 33], [21, 23]], 3, '=', 'l').line([[23, 22], [32, 15]], 3, '=', 'l').line([[23, 34], [31, 27]], 3, '=', 'l').line([[11, 42], [12, 34], [21, 24], [32, 15], [45, 10], [45, 2]], 2.3, ',', '.*').crack(110);
    for (const [c, r] of [[16, 34], [26, 23], [39, 11]]) p.set(c, r, '^');
    p.columns([7, 32], [17, 21], [28, 12], [40, 7], [49, 7]);
    p.put([['idol', 10, 32], ['pyre_brazier', 8, 36], ['pyre_brazier', 15, 36], ['skulls', 12, 37], ['obelisk', 20, 21], ['obelisk', 25, 22], ['iron_cage', 15, 24], ['fire_altar', 31, 12], ['pyre_brazier', 29, 15], ['pyre_brazier', 35, 12], ['skulls', 33, 13], ['idol', 45, 7], ['obelisk', 43, 8], ['obelisk', 48, 8], ['pyre_brazier', 42, 13], ['pyre_brazier', 48, 13], ['obsidian_spire', 50, 12], ['obsidian_spire', 41, 22], ['lava_cracks', 38, 21], ['slag_heap', 36, 25], ['weapon_rack', 37, 20], ['skulls', 29, 32], ['iron_cage', 26, 35], ['obsidian_spire', 22, 36], ['fire_altar', 44, 34], ['obelisk', 42, 35], ['obelisk', 48, 35], ['skulls', 45, 37], ['cult_banner', 31, 8], ['cult_banner', 43, 3], ['cult_banner', 49, 3], ['furnace_grate', 28, 9], ['lava_fall', 26, 9], ['cult_banner', 9, 29], ['torch', 13, 38], ['torch', 19, 25], ['torch', 30, 17], ['torch', 42, 10], ['torch', 38, 24], ['torch', 44, 38], ['barrel', 17, 39], ['barrel', 33, 24], ['barrel', 46, 14], ['urn', 6, 35], ['urn', 6, 37], ['crate', 47, 38], ['urn', 50, 9], ['crate', 24, 33]]);
    p.pack([13, 36, 4], [22, 25, 3], [33, 17, 3], [45, 12, 4], [45, 36, 3], [30, 30, 2]);
    out.push(p.done());
  }
  // Open ash fields, split by a river of lava.
  {
    const p = piece('The Slag Fields', 'path', 56, 42, 205);
    p.poly([[6, 38], [2, 30], [6, 22], [3, 14], [10, 7], [22, 9], [29, 5], [41, 5], [52, 10], [50, 19], [53, 28], [46, 37], [35, 35], [27, 39], [16, 37]], ':');
    p.disc(13, 25, 2.8, '~').poly([[40, 24], [45, 22], [46, 27], [41, 28]], '~').disc(34, 11, 2.4, '~');
    p.socket('s', 21, 40, 21, 36).socket('w', 1, 17, 7, 17).socket('n', 25, 1, 25, 9).socket('e', 54, 14, 48, 14).socket('e', 54, 30, 48, 30).nibble(520);
    p.walls(3, 23, 5, 14, 2).walls(38, 53, 4, 14, 3);
    p.line([[17, 9], [20, 17], [31, 22], [33, 30], [39, 37]], 4, 'l', '.:').disc(30, 21, 3.8, 'l', '.:').disc(9, 33, 2.2, 'l', '.:').disc(47, 17, 2, 'l', '.:');
    p.line([[15, 18], [24, 14]], 3, '=', 'l').line([[26, 30], [38, 27]], 3, '=', 'l').line([[25, 25], [34, 17]], 3, '=', 'l');
    p.line([[21, 40], [22, 32], [38, 27], [48, 30]], 2.2, '.', ':').line([[2, 17], [14, 18], [26, 14], [38, 16], [48, 14]], 2.2, '.', ':').crack(50);
    p.put([['slag_heap', 8, 12], ['slag_heap', 11, 11], ['obsidian_spire', 14, 12], ['obsidian_spire', 6, 25], ['slag_heap', 8, 27], ['obsidian_spire', 17, 23], ['lava_cracks', 12, 20], ['lava_cracks', 17, 29], ['lava_cracks', 25, 34], ['iron_cage', 11, 30], ['skulls', 13, 31], ['slag_heap', 14, 35], ['obsidian_spire', 28, 36], ['crucible', 18, 33], ['anvil', 20, 31], ['idol', 27, 10], ['pyre_brazier', 25, 12], ['pyre_brazier', 30, 11], ['skulls', 28, 12], ['obsidian_spire', 39, 9], ['obsidian_spire', 42, 11], ['slag_heap', 45, 10], ['lava_cracks', 40, 14], ['chain_post', 37, 20], ['iron_cage', 40, 19], ['skulls', 39, 21], ['slag_heap', 49, 22], ['obsidian_spire', 48, 25], ['forge', 43, 31], ['anvil', 42, 33], ['slag_heap', 46, 33], ['weapon_rack', 38, 31], ['lava_cracks', 50, 27], ['obelisk', 23, 20], ['lava_fall', 17, 7], ['furnace_grate', 45, 6], ['chains', 12, 6], ['torch', 12, 16], ['torch', 26, 16], ['torch', 38, 17], ['torch', 23, 31], ['torch', 40, 29], ['torch', 10, 22], ['barrel', 18, 26], ['barrel', 36, 14], ['barrel', 46, 29], ['urn', 6, 12], ['urn', 5, 14], ['crate', 44, 34], ['crate', 16, 34], ['urn', 50, 12]]);
    p.pack([11, 15, 4], [9, 29, 3], [29, 14, 3], [43, 14, 4], [23, 28, 4], [44, 30, 2]);
    out.push(p.done());
  }
  // Side path: the armourers' strongbox.
  {
    const p = piece('The Sealed Armoury', 'side', 34, 30, 206, { reward: ['tomb', 16, 9] });
    p.poly([[5, 22], [5, 14], [9, 6], [25, 6], [29, 14], [28, 23], [21, 26], [12, 26]]).socket('s', 17, 28, 17, 24).socket('w', 1, 18, 7, 18).socket('e', 32, 18, 27, 18).nibble(170);
    p.walls(5, 29, 5, 14, 3);
    p.line([[8, 12], [11, 18], [9, 25]], 2.2, 'l', '.').line([[26, 12], [23, 18], [25, 25]], 2.2, 'l', '.').line([[4, 18], [13, 18]], 3, '=', 'l').line([[21, 18], [30, 18]], 3, '=', 'l');
    p.line([[17, 28], [17, 12]], 2.4, ',', '.').poly([[12, 8], [22, 8], [22, 13], [12, 13]], '*', '.,').crack(34);
    p.put([['strongbox', 16, 9], ['pyre_brazier', 13, 9], ['pyre_brazier', 20, 9], ['weapon_rack', 10, 8], ['weapon_rack', 22, 8], ['anvil', 12, 14], ['forge', 20, 14], ['skulls', 15, 11], ['chain_post', 13, 21], ['chain_post', 20, 21], ['slag_heap', 26, 21], ['slag_heap', 7, 21], ['cult_banner', 14, 5], ['cult_banner', 20, 5], ['torch', 14, 16], ['torch', 19, 17], ['crate', 24, 10], ['urn', 11, 10], ['urn', 23, 10], ['barrel', 16, 23]]);
    p.pack([17, 15, 4], [17, 21, 2]);
    out.push(p.done());
  }
  // Side path: a shrine ringed with fire.
  {
    const p = piece('The Pyre Shrine', 'side', 34, 30, 207, { reward: ['shrine', 17, 10] });
    p.poly([[9, 13], [11, 6], [17, 4], [23, 6], [26, 13], [22, 18], [12, 18]]).poly([[12, 22], [21, 21], [23, 25], [17, 27], [12, 26]]).line([[17, 17], [17, 23]], 3, '=', '~#').socket('s', 17, 28, 17, 24).socket('w', 1, 12, 11, 12).socket('e', 32, 12, 23, 12).nibble(150);
    p.walls(8, 27, 3, 9, 2).disc(17.5, 11, 5.6, 'l', '.').disc(17.5, 11, 3.8, '*', 'l').line([[17.5, 12], [17.5, 19]], 3, '=', 'l').line([[9, 12], [15, 12]], 2.4, '=', 'l').line([[20, 12], [26, 12]], 2.4, '=', 'l').crack(16);
    p.put([['obelisk', 15, 9], ['obelisk', 20, 9], ['pyre_brazier', 12, 16], ['pyre_brazier', 22, 16], ['obsidian_spire', 11, 9], ['obsidian_spire', 24, 9], ['skulls', 14, 24], ['slag_heap', 20, 24], ['lava_cracks', 16, 25], ['torch', 16, 14], ['torch', 19, 14], ['urn', 12, 8], ['urn', 23, 8]]);
    p.pack([17, 13, 4]);
    out.push(p.done());
  }
  // The way to the Pyre Seraph.
  {
    const p = piece("The Seraph's Stair", 'gate', 50, 38, 208, { door: [24, 4], merchant: [30, 7] });
    p.poly([[20, 35], [17, 29], [7, 28], [5, 18], [12, 14], [13, 5], [37, 5], [38, 14], [45, 18], [43, 28], [33, 29], [30, 35]]);
    p.poly([[11, 20], [16, 18], [18, 23], [12, 25]], '~').poly([[34, 18], [39, 20], [38, 25], [32, 23]], '~');
    p.socket('s', 25, 36, 25, 32).socket('w', 1, 22, 8, 22).socket('e', 48, 22, 42, 22).nibble(260);
    p.poly([[10, 0], [40, 0], [40, 5], [10, 5]], '#').walls(4, 46, 4, 20, 3).poly([[14, 5], [36, 5], [36, 9], [14, 9]], '.').poly([[24, 4], [26, 4], [26, 5], [24, 5]], '.');
    p.poly([[15, 10], [19, 10], [19, 16], [15, 16]], 'l', '.').poly([[31, 10], [35, 10], [35, 16], [31, 16]], 'l', '.').line([[18, 30], [23, 35]], 2.2, 'l', '.');
    p.poly([[20, 11], [30, 11], [32, 18], [29, 26], [21, 26], [18, 18]], '*', '.').line([[25, 4], [25, 37]], 2.6, ',', '.*l').crack(70).columns([20, 12], [28, 12], [20, 22], [28, 22]);
    for (const [c, r] of [[22, 18], [27, 18]]) p.set(c, r, '^');
    p.put([['lava_fall', 17, 4], ['lava_fall', 32, 4], ['cult_banner', 20, 4], ['cult_banner', 29, 4], ['furnace_grate', 35, 4], ['furnace_grate', 14, 4], ['idol', 20, 6], ['idol', 27, 6], ['pyre_brazier', 18, 7], ['pyre_brazier', 32, 6], ['obelisk', 23, 10], ['obelisk', 26, 10], ['skulls', 34, 8], ['obelisk', 19, 19], ['obelisk', 31, 19], ['iron_cage', 8, 19], ['iron_cage', 41, 20], ['chain_post', 10, 26], ['chain_post', 40, 26], ['slag_heap', 8, 25], ['obsidian_spire', 42, 24], ['lava_cracks', 22, 29], ['lava_cracks', 28, 31], ['pyre_brazier', 22, 31], ['pyre_brazier', 28, 29], ['skulls', 20, 28], ['torch', 22, 15], ['torch', 27, 15], ['torch', 20, 26], ['torch', 30, 26], ['barrel', 12, 17], ['barrel', 38, 17], ['urn', 14, 6], ['urn', 35, 6], ['crate', 41, 26], ['crate', 9, 23]]);
    p.pack([25, 16, 4], [25, 28, 3], [39, 19, 3]);
    out.push(p.done());
  }
  return out;
}
