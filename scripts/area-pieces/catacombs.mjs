/** The Catacombs: flooded mines, glowing caves and drowned tombs, over a lake. */
export function catacombs(piece) {
  const out = [];
  // Start: a landing stage where a boat was pulled ashore.
  {
    const p = piece('The Drowned Landing', 'start', 40, 30, 101, { start: [19, 22] });
    p.disc(19, 21, 7.5).disc(12, 16, 6).disc(26, 13, 7).disc(29, 19, 5).socket('n', 25, 1, 26, 8).socket('w', 1, 15, 8, 15).socket('e', 38, 17, 31, 17).nibble(220);
    p.walls(5, 34, 5, 15, 3);
    p.poly([[10, 22], [16, 24], [21, 28], [20, 30], [9, 30]], 'w', '.').line([[23, 5], [21, 12], [14, 18], [12, 27]], 2.6, 'w', '.').line([[16, 14], [22, 17]], 3, '*', 'w.').crack(40);
    p.put([['boat', 16, 24], ['lantern', 22, 24], ['lantern', 15, 19], ['saint', 23, 18], ['giant_cap', 9, 13], ['glowcaps', 11, 14], ['glowcaps', 8, 17], ['coffin', 28, 10], ['coffin', 30, 11], ['skulls', 29, 13], ['stalagmite', 32, 20], ['boulders', 30, 22], ['ribcage', 27, 16], ['tools', 24, 25], ['moonbeam', 19, 22], ['moonbeam', 27, 12], ['torch', 17, 18], ['torch', 23, 21], ['torch', 27, 8], ['crate', 24, 23], ['crate', 25, 24], ['urn', 32, 14], ['barrel', 14, 12]]);
    p.pack([28, 14, 2]);
    out.push(p.done());
  }
  // A mine dug through solid rock. Follow the rails.
  {
    const p = piece('The Old Workings', 'path', 54, 42, 102);
    p.poly([[4, 37], [2, 26], [5, 14], [3, 6], [14, 2], [28, 4], [42, 1], [51, 7], [50, 18], [52, 30], [47, 39], [33, 37], [22, 40], [10, 41]], '#');
    const way = [[10, 36], [10, 27], [20, 24], [20, 13], [33, 12], [33, 22], [43, 26], [43, 10]];
    p.line(way, 6, '.', '#').disc(10, 32, 5, '.', '#').disc(20, 13, 5.5, '.', '#').disc(34, 22, 6, '.', '#').disc(43, 11, 5.5, '.', '#').disc(43, 27, 5, '.', '#');
    p.line([[20, 24], [27, 31]], 4.5, '.', '#').disc(28, 31, 4.6, '.', '#').line([[10, 27], [8, 16]], 4, '.', '#').disc(9, 14, 4, '.', '#').line([[28, 31], [40, 30]], 4, '.', '#');
    p.socket('s', 10, 40, 10, 34).socket('n', 43, 1, 43, 9).socket('e', 52, 27, 45, 27).socket('w', 1, 15, 8, 15).socket('s', 29, 39, 28, 32);
    p.poly([[31, 20], [36, 19], [37, 23], [33, 25]], '~', '.').nibble(60, '#');
    p.disc(9, 14, 2.6, 'w', '.').disc(28, 32, 2.6, 'w', '.').disc(16, 11, 2, ':', '.').disc(42, 29, 2.4, ':', '.');
    p.rail([[10, 38], [10, 27], [20, 24], [20, 13], [30, 12], [30, 17], [39, 25], [43, 25], [43, 4]]).rail([[20, 24], [26, 28]]).crack(80);
    for (const [c, r] of [[21, 20], [36, 25], [43, 17]]) p.set(c, r, '^');
    p.put([['mine_post', 7, 30], ['mine_post', 13, 30], ['minecart', 12, 33], ['tools', 8, 34], ['lantern', 13, 35], ['mine_post', 17, 15], ['mine_post', 23, 15], ['minecart', 17, 11], ['crystals', 16, 14], ['lantern', 23, 11], ['boulders', 22, 16], ['crystals', 29, 28], ['crystals', 31, 31], ['glowcaps', 26, 33], ['ribcage', 29, 34], ['lantern', 30, 22], ['mine_post', 38, 21], ['tools', 33, 17], ['boulders', 32, 27], ['minecart', 45, 9], ['mine_post', 40, 13], ['mine_post', 46, 13], ['crystals', 40, 8], ['lantern', 46, 11], ['glowcaps', 7, 12], ['giant_cap', 11, 12], ['glowcaps', 11, 16], ['skulls', 6, 16], ['coffin', 46, 28], ['skulls', 45, 30], ['stalagmite', 40, 29], ['roots', 20, 8], ['wall_caps', 10, 10], ['roots', 33, 8], ['moonbeam', 20, 13], ['moonbeam', 34, 22], ['moonbeam', 10, 32], ['torch', 12, 28], ['torch', 22, 22], ['torch', 27, 13], ['torch', 37, 25], ['torch', 41, 17], ['torch', 25, 30], ['barrel', 22, 19], ['barrel', 35, 14], ['barrel', 45, 21], ['crate', 8, 35], ['crate', 24, 13], ['crate', 46, 8], ['urn', 10, 11], ['urn', 30, 33]]);
    p.pack([20, 17, 3], [28, 30, 3], [33, 15, 3], [42, 26, 4], [43, 12, 3], [9, 17, 2]);
    out.push(p.done());
  }
  // A cave of mushrooms, cut in two by a stream that pours over the edge.
  {
    const p = piece('Glowcap Hollow', 'path', 54, 42, 103);
    p.poly([[6, 36], [2, 29], [5, 20], [3, 12], [11, 6], [21, 8], [28, 4], [40, 6], [50, 11], [51, 21], [47, 27], [50, 34], [42, 39], [32, 35], [23, 39], [13, 39]], ':');
    p.disc(17, 26, 3.4, '~').poly([[36, 15], [41, 13], [44, 18], [40, 21], [36, 19]], '~').disc(28, 12, 2, '~');
    p.socket('s', 11, 40, 11, 35).socket('w', 1, 16, 7, 16).socket('n', 33, 1, 33, 8).socket('e', 52, 17, 47, 17).socket('e', 52, 33, 45, 33).nibble(500);
    p.walls(3, 30, 4, 14, 3).walls(36, 52, 5, 14, 2);
    p.line([[21, 8], [22, 16], [29, 21], [28, 28], [33, 36]], 4.4, 'w', '.:').disc(29, 22, 4.6, 'w', '.:').disc(44, 29, 3, 'w', '.:');
    p.line([[11, 40], [12, 32], [22, 31], [34, 28], [45, 33]], 2.2, '.', ':').line([[2, 16], [12, 17], [24, 17], [34, 22], [46, 24], [47, 17]], 2.2, '.', ':').disc(31, 22, 2.2, '*', 'w').crack(60);
    p.put([['saint', 31, 21], ['giant_cap', 8, 12], ['giant_cap', 12, 10], ['giant_cap', 16, 13], ['glowcaps', 10, 13], ['glowcaps', 14, 12], ['glowcaps', 18, 11], ['giant_cap', 8, 24], ['giant_cap', 6, 29], ['glowcaps', 10, 26], ['glowcaps', 8, 31], ['root_knot', 12, 21], ['ribcage', 14, 34], ['glowcaps', 19, 34], ['giant_cap', 22, 35], ['giant_cap', 33, 11], ['glowcaps', 35, 12], ['giant_cap', 39, 9], ['root_knot', 45, 13], ['glowcaps', 43, 12], ['giant_cap', 48, 20], ['glowcaps', 46, 21], ['crystals', 40, 25], ['boulders', 38, 24], ['giant_cap', 41, 34], ['giant_cap', 46, 30], ['glowcaps', 43, 35], ['glowcaps', 38, 31], ['lantern', 13, 30], ['lantern', 35, 25], ['lantern', 45, 23], ['coffin', 37, 36], ['skulls', 36, 34], ['bones', 24, 13], ['stalagmite', 33, 32], ['wall_caps', 9, 7], ['roots', 14, 6], ['waterfall', 22, 7], ['moonbeam', 30, 23], ['moonbeam', 12, 14], ['moonbeam', 44, 30], ['torch', 14, 18], ['torch', 20, 30], ['torch', 33, 20], ['torch', 42, 23], ['torch', 33, 8], ['torch', 40, 32], ['barrel', 24, 33], ['barrel', 18, 18], ['barrel', 36, 28], ['urn', 6, 14], ['urn', 7, 13], ['crate', 47, 31], ['urn', 49, 14]]);
    p.pack([13, 15, 4], [8, 27, 3], [37, 10, 3], [42, 25, 4], [37, 33, 3]);
    out.push(p.done());
  }
  // A walk around a flooded court, with an island in the middle.
  {
    const p = piece('The Sunken Cloister', 'path', 52, 46, 104);
    p.poly([[7, 33], [4, 20], [10, 9], [24, 4], [38, 6], [48, 16], [47, 31], [39, 41], [25, 43], [13, 41]]);
    p.poly([[15, 31], [13, 21], [18, 14], [27, 11], [36, 13], [40, 20], [38, 30], [32, 35], [22, 36]], '~').disc(27, 24, 5);
    p.socket('s', 24, 44, 24, 40).socket('w', 1, 23, 7, 23).socket('n', 31, 1, 31, 7).socket('e', 50, 22, 45, 22).socket('w', 5, 39, 14, 38).nibble(480);
    p.walls(5, 24, 4, 20, 3).walls(33, 48, 4, 18, 3);
    p.line([[27, 24], [13, 28]], 2.6, '=', '~#').line([[28, 24], [35, 12]], 2.6, '=', '~#').line([[29, 25], [35, 34]], 2.6, '=', '~#');
    p.line([[24, 42], [13, 37], [9, 26], [10, 18], [17, 10], [27, 8], [39, 10], [44, 20], [43, 31], [36, 38], [24, 42]], 2.2, '*', '.').line([[11, 9], [8, 16]], 2, 'w', '.').line([[40, 37], [46, 28]], 2.4, 'w', '.').line([[16, 40], [20, 43]], 3, 'w', '.').crack(90);
    for (const spot of [[14, 13], [40, 13], [41, 33], [13, 34]]) p.columns(spot);
    p.put([['saint', 27, 22], ['lantern', 24, 23], ['lantern', 30, 23], ['glowcaps', 25, 27], ['skulls', 28, 27], ['coffin', 7, 18], ['coffin', 7, 21], ['coffin', 8, 29], ['coffin', 10, 33], ['skulls', 9, 20], ['bones', 9, 31], ['saint', 19, 8], ['saint', 24, 7], ['glowcaps', 21, 8], ['coffin', 36, 8], ['coffin', 42, 12], ['bones', 38, 9], ['saint', 45, 18], ['saint', 45, 26], ['boat', 43, 29], ['ribcage', 37, 40], ['root_knot', 31, 40], ['giant_cap', 18, 39], ['glowcaps', 20, 40], ['giant_cap', 28, 40], ['stalagmite', 41, 36], ['boulders', 34, 41], ['crystals', 44, 33], ['waterfall', 16, 7], ['wall_caps', 20, 4], ['moonbeam', 27, 25], ['moonbeam', 9, 22], ['moonbeam', 44, 22], ['torch', 11, 28], ['torch', 12, 16], ['torch', 29, 8], ['torch', 42, 19], ['torch', 40, 34], ['torch', 23, 39], ['barrel', 9, 25], ['barrel', 33, 9], ['barrel', 44, 24], ['urn', 8, 19], ['urn', 37, 8], ['crate', 35, 39], ['urn', 43, 14], ['urn', 11, 35]]);
    p.pack([9, 24, 3], [22, 9, 3], [27, 25, 3], [43, 17, 4], [32, 39, 4]);
    out.push(p.done());
  }
  // Round islets on crystal roots, with more than one way across.
  {
    const p = piece('The Stepping Isles', 'path', 56, 44, 105);
    for (const [x, y, r] of [[10, 36, 6.4], [13, 21, 6.2], [26, 30, 6.6], [27, 13, 6.4], [40, 23, 7], [45, 8, 6], [43, 37, 5.4]]) p.disc(x, y, r);
    p.socket('s', 10, 42, 10, 37).socket('w', 1, 20, 9, 20).socket('n', 45, 1, 45, 7).socket('e', 54, 23, 44, 23).socket('e', 54, 37, 45, 37).nibble(420);
    p.walls(6, 20, 14, 19, 2).walls(20, 34, 5, 11, 3).walls(38, 52, 1, 6, 2).walls(33, 48, 15, 20, 2);
    for (const line of [[[10, 33], [13, 25]], [[14, 34], [22, 31]], [[17, 19], [23, 15]], [[26, 25], [27, 18]], [[30, 28], [36, 25]], [[31, 12], [41, 9]], [[41, 18], [44, 12]], [[30, 33], [40, 37]]]) p.line(line, 2.6, '=', '~#');
    p.disc(13, 21, 3, ':', '.').disc(27, 13, 3.4, 'w', '.').disc(40, 23, 3.6, '*', '.').disc(26, 30, 3.2, ':', '.').disc(43, 37, 2.4, 'w', '.').crack(60);
    p.put([['crystals', 7, 34], ['crystals', 12, 39], ['boulders', 6, 37], ['lantern', 13, 34], ['giant_cap', 11, 19], ['giant_cap', 15, 22], ['glowcaps', 13, 19], ['glowcaps', 10, 23], ['root_knot', 16, 18], ['ribcage', 25, 28], ['stalagmite', 22, 28], ['glowcaps', 29, 32], ['giant_cap', 23, 33], ['boat', 24, 16], ['lantern', 31, 14], ['crystals', 23, 10], ['skulls', 30, 10], ['saint', 40, 21], ['crystals', 36, 20], ['crystals', 44, 26], ['coffin', 38, 27], ['coffin', 36, 25], ['bones', 40, 27], ['lantern', 43, 20], ['minecart', 43, 6], ['tools', 46, 7], ['lantern', 48, 9], ['boulders', 42, 10], ['giant_cap', 41, 35], ['glowcaps', 44, 39], ['glowcaps', 46, 35], ['waterfall', 27, 5], ['wall_caps', 12, 13], ['moonbeam', 40, 24], ['moonbeam', 27, 14], ['moonbeam', 13, 21], ['torch', 8, 37], ['torch', 12, 24], ['torch', 26, 26], ['torch', 30, 17], ['torch', 42, 25], ['torch', 46, 10], ['barrel', 24, 31], ['barrel', 38, 22], ['barrel', 28, 17], ['urn', 8, 22], ['crate', 45, 38], ['crate', 42, 39], ['urn', 43, 39], ['urn', 48, 7]]);
    p.pack([13, 21, 3], [27, 30, 4], [27, 16, 3], [41, 24, 4], [45, 9, 3], [43, 36, 2]);
    out.push(p.done());
  }
  // Side path: a smuggler's coffin with more than bones in it.
  {
    const p = piece("The Smuggler's Cave", 'side', 34, 30, 106, { reward: ['tomb', 17, 9] });
    p.disc(17, 12, 8.4).disc(10, 18, 5).disc(24, 19, 5.4).disc(17, 23, 4).socket('s', 17, 28, 17, 23).socket('w', 1, 19, 9, 19).socket('e', 32, 20, 25, 20).nibble(180);
    p.walls(5, 29, 2, 12, 3);
    p.disc(9, 18, 2.6, 'w', '.').line([[23, 5], [24, 12], [27, 22]], 2.4, 'w', '.').poly([[13, 8], [21, 8], [21, 12], [13, 12]], '*', '.').rail([[17, 28], [17, 13]]).crack(30);
    p.put([['coffin', 17, 9], ['lantern', 14, 9], ['lantern', 20, 9], ['boat', 8, 16], ['crystals', 11, 10], ['crystals', 23, 12], ['glowcaps', 12, 12], ['glowcaps', 22, 14], ['tools', 13, 20], ['minecart', 18, 18], ['ribcage', 21, 22], ['skulls', 16, 11], ['stalagmite', 26, 16], ['waterfall', 23, 4], ['roots', 13, 4], ['moonbeam', 17, 11], ['torch', 13, 15], ['torch', 21, 16], ['crate', 12, 7], ['crate', 13, 7], ['urn', 21, 7], ['urn', 22, 8], ['crate', 11, 8], ['barrel', 20, 20]]);
    p.pack([17, 14, 4], [17, 21, 2]);
    out.push(p.done());
  }
  // Side path: a shrine the mushrooms have claimed.
  {
    const p = piece('The Spore Shrine', 'side', 32, 30, 107, { reward: ['shrine', 16, 9] });
    p.disc(16, 11, 7.6, ':').disc(16, 23, 4.2, ':').line([[16, 17], [16, 20]], 3, '=', '~#').socket('s', 16, 28, 16, 24).socket('w', 1, 12, 9, 12).socket('e', 30, 10, 22, 10).nibble(170);
    p.walls(8, 25, 2, 9, 2).disc(16.5, 10, 5.4, 'w', '.:').disc(16.5, 10, 3.2, '*', 'w').line([[16.5, 12], [16.5, 18]], 2.2, '*', 'w:').crack(16);
    p.put([['giant_cap', 10, 9], ['giant_cap', 22, 12], ['giant_cap', 12, 16], ['glowcaps', 11, 12], ['glowcaps', 21, 15], ['glowcaps', 10, 14], ['glowcaps', 22, 8], ['saint', 14, 9], ['saint', 19, 9], ['root_knot', 20, 16], ['glowcaps', 14, 23], ['giant_cap', 19, 22], ['skulls', 14, 25], ['wall_caps', 14, 3], ['roots', 18, 3], ['moonbeam', 16, 11], ['torch', 13, 15], ['torch', 19, 14], ['urn', 10, 7], ['urn', 22, 7]]);
    p.pack([16, 13, 4]);
    out.push(p.done());
  }
  // The way to the Dread Shade, between two black pools.
  {
    const p = piece('The Black Stair', 'gate', 48, 38, 108, { door: [22, 4], merchant: [28, 8] });
    p.poly([[18, 35], [9, 31], [4, 23], [8, 15], [13, 5], [34, 5], [39, 14], [44, 22], [40, 31], [30, 34]]);
    p.disc(11, 23, 3, '~').poly([[33, 20], [38, 22], [36, 27], [31, 26]], '~');
    p.socket('s', 23, 36, 23, 32).socket('w', 1, 24, 7, 25).socket('e', 46, 23, 41, 23).nibble(280);
    p.poly([[10, 0], [37, 0], [37, 5], [10, 5]], '#').walls(6, 42, 4, 18, 3).poly([[14, 5], [33, 5], [33, 9], [14, 9]], '.').poly([[22, 4], [24, 4], [24, 5], [22, 5]], '.');
    p.disc(15, 15, 3.6, 'w', '.').disc(31, 15, 3.6, 'w', '.').line([[16, 18], [17, 28], [14, 33]], 2.4, 'w', '.');
    p.line([[23, 4], [23, 12], [21, 22], [24, 29], [23, 37]], 2.8, '*', '.w').crack(60).columns([17, 11], [28, 11], [16, 22], [28, 23]);
    p.put([['waterfall', 17, 4], ['waterfall', 29, 4], ['roots', 14, 4], ['roots', 32, 4], ['wall_caps', 26, 4], ['saint', 20, 6], ['saint', 25, 6], ['lantern', 18, 7], ['lantern', 30, 7], ['coffin', 15, 7], ['skulls', 16, 9], ['boat', 32, 13], ['boat', 12, 15], ['glowcaps', 18, 18], ['glowcaps', 28, 18], ['giant_cap', 34, 17], ['giant_cap', 10, 18], ['crystals', 8, 27], ['crystals', 38, 29], ['ribcage', 26, 30], ['stalagmite', 35, 30], ['boulders', 12, 29], ['root_knot', 20, 31], ['bones', 30, 29], ['lantern', 20, 25], ['lantern', 27, 21], ['moonbeam', 23, 13], ['moonbeam', 23, 27], ['torch', 20, 10], ['torch', 26, 10], ['torch', 20, 20], ['torch', 26, 26], ['barrel', 13, 20], ['barrel', 33, 29], ['urn', 14, 6], ['urn', 33, 6], ['crate', 40, 25], ['crate', 8, 25]]);
    p.pack([23, 15, 4], [24, 26, 3], [35, 19, 3]);
    out.push(p.done());
  }
  return out;
}
