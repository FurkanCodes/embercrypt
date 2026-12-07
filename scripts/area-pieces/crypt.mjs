/** The Crypt: a ruined cathedral and its graves, over a dark drop. */
export function crypt(piece) {
  const out = [];
  // 1. Start: a ledge the path climbs away from.
  {const p=piece('The Broken Stair','start',36,30,11,{start:[14,23]});
  p.poly([[7,28],[5,22],[9,17],[6,11],[11,7],[18,9],[23,5],[31,5],[32,11],[27,15],[29,21],[23,26],[15,28]]).socket('n',28,1,27,8).socket('w',1,13,9,13).socket('e',34,9,28,9).nibble(260);
  p.walls(5,24,4,16,3).line([[14,25],[16,19],[21,13],[28,7]],2.4,',','.').disc(21,13,2.6,'*','.,').poly([[14,15],[18,17],[17,20],[13,19]],'~').crack(60);
  p.put([['knight',11,21],['knight',18,23],['candles',12,22],['candles',17,24],['skulls',9,24],['rubble',21,24],['angel',24,12],['candles',25,13],['bones',8,19],['sarcophagus_open',9,10],['bones',12,11],['rubble',11,12],['candelabra',13,10],['fence',25,20],['fence',26,20],['tomb_broken',24,18],['stump',25,8],['moonbeam',14,23],['moonbeam',23,16],['torch',11,24],['torch',19,20],['torch',25,10],['urn',8,13],['urn',9,13],['crate',26,17],['barrel',20,10]]);
  p.pack([25,15,2]);out.push(p.done())}
  // 2. Two broken towers with a long slanting span, and islets beside it.
  {const p=piece('The Long Span','path',46,44,22);
  p.poly([[3,41],[2,33],[7,28],[14,29],[18,34],[17,40],[10,43]]).poly([[28,13],[30,5],[38,3],[44,8],[43,16],[36,19],[30,18]]).poly([[18,24],[22,20],[28,22],[28,27],[22,29]]).poly([[33,27],[38,25],[41,29],[38,34],[33,33]]).poly([[8,17],[14,14],[17,18],[13,22],[8,21]]);
  p.socket('s',9,42,9,38).socket('w',1,35,6,35).socket('n',37,1,37,6).socket('e',44,12,39,12).socket('w',5,18,10,18).nibble(380);
  p.walls(2,19,27,34,2).walls(27,45,2,10,3).walls(17,29,19,23,1).walls(7,18,13,18,2);
  p.line([[14,32],[21,26]],3,'=','~#').line([[26,22],[32,15]],3,'=','~#').line([[28,25],[34,29]],2.4,'=','~#').line([[15,18],[20,23]],2.4,'=','~#');
  p.line([[9,38],[14,33]],2.2,',','.').line([[32,15],[37,6]],2.2,',','.').disc(37,11,2.7,'*','.,').crack(90);
  p.put([['knight',13,34],['knight',11,31],['sarcophagus',5,34],['candles',8,34],['bones',5,36],['skulls',14,38],['candelabra',12,39],['tomb_broken',6,39],['rubble',23,22],['angel',23,24],['candles',22,25],['candles',24,25],['bookshelf',34,28],['bones',36,30],['skulls',38,30],['dead_tree',11,17],['rubble',13,18],['skulls',10,20],['knight',33,9],['knight',40,9],['sarcophagus_open',39,14],['candelabra',34,15],['bones',32,12],['rubble',41,10],['moonbeam',23,26],['moonbeam',37,12],['moonbeam',9,36],['torch',10,34],['torch',26,24],['torch',35,8],['torch',40,12],['urn',35,31],['urn',36,32],['crate',37,31],['urn',12,20],['barrel',36,16],['barrel',15,36],['crate',7,32]]);
  p.pack([10,36,3],[25,25,3],[37,10,4],[12,18,2]);out.push(p.done())}
  // 3. A hall whose floor fell in along a slant.
  {const p=piece('The Fallen Hall','path',56,42,33);
  p.poly([[5,38],[3,30],[7,24],[4,15],[9,8],[20,9],[26,5],[38,6],[43,4],[51,9],[53,19],[49,24],[52,32],[46,38],[34,36],[28,39],[17,37],[11,40]]);
  p.poly([[13,27],[17,22],[25,20],[29,15],[37,12],[41,15],[37,20],[32,22],[29,27],[21,29],[16,31]],'~').poly([[43,27],[47,26],[48,30],[44,32]],'~');
  p.socket('s',22,40,22,35).socket('w',1,19,8,19).socket('e',54,14,49,14).socket('n',32,1,33,9).socket('e',54,34,47,34).nibble(520);
  p.walls(4,28,4,16,3).walls(36,53,3,14,3);
  p.line([[22,37],[24,32],[34,28],[42,22],[46,12]],2.3,',','.').line([[33,4],[26,12],[14,17],[8,19]],2.3,',','.').line([[20,27],[27,18]].reverse(),0,'.');
  p.line([[23,30],[19,19]],2.4,'=','~#').disc(44,18,2.6,'*','.,').crack(170);
  for(const[c,r]of[[12,12],[22,13],[39,25],[33,31],[47,20],[10,33]]){for(const[a,b]of[[0,0],[1,0],[0,1],[1,1]])p.set(c+a,r+b,'P')}
  for(const[c,r]of[[16,33],[42,11],[28,11]])p.set(c,r,'P');
  p.put([['sarcophagus',7,11],['candles',9,12],['bones',7,13],['knight',15,11],['altar',17,11],['knight',19,11],['candelabra',16,12],['candelabra',20,12],['skulls',18,13],['sarcophagus_open',46,10],['sarcophagus',49,12],['candelabra',48,11],['bones',45,13],['angel',41,18],['candles',42,19],['bookshelf',7,28],['bookshelf',5,31],['rubble',9,29],['bones',8,31],['skulls',13,35],['rubble',18,33],['rubble',31,30],['bones',36,32],['tomb_broken',44,35],['dead_tree',49,30],['rubble',39,27],['knight',27,34],['knight',36,27],['rubble',11,23],['skulls',30,10],['moonbeam',22,25],['moonbeam',36,16],['moonbeam',47,15],['moonbeam',9,22],['torch',12,14],['torch',24,15],['torch',26,32],['torch',43,21],['torch',49,17],['torch',13,31],['barrel',30,32],['barrel',11,18],['barrel',45,23],['urn',8,9],['urn',10,9],['crate',6,29],['crate',50,20],['urn',51,20],['urn',40,34],['crate',41,34]]);
  p.pack([18,15,4],[30,33,3],[45,15,4],[9,26,3]);out.push(p.done())}
  // 4. Graves on a hillside that slips into the dark.
  {const p=piece('Cliffside Graves','path',54,42,44);
  p.poly([[4,36],[6,28],[2,21],[8,13],[18,11],[24,6],[35,4],[45,7],[52,14],[50,24],[52,31],[45,37],[38,33],[31,37],[22,35],[14,40],[7,40]]);
  p.poly([[15,27],[21,25],[24,29],[18,32]],'~').poly([[33,14],[38,12],[42,16],[38,21],[34,19]],'~').poly([[9,19],[12,18],[12,22]],'~');
  p.socket('s',10,40,10,36).socket('e',52,18,46,18).socket('n',41,1,40,8).socket('w',1,24,6,24).socket('e',52,33,46,33).nibble(520);
  for(let r=0;r<p.h;r++)for(let c=0;c<p.w;c++)if(p.at(c,r)==='.')p.set(c,r,':');
  p.walls(7,27,4,15,2).walls(43,52,4,14,3);
  p.line([[10,40],[12,33],[22,21],[30,24],[42,26],[46,18],[41,10],[41,2]],2.8,'.',':').line([[2,24],[14,25],[18,23]],2.4,'.',':').disc(29,23,3.1,'*',':.').crack(120);
  p.put([['angel',29,22],['candles',27,23],['candles',31,23],['tomb_round',14,16],['tomb_cross',17,15],['tomb_round',20,16],['tomb_broken',15,19],['tomb_cross',18,19],['skulls',16,17],['fence',12,14],['fence',13,14],['fence',14,14],['dead_tree',10,15],['tomb_cross',24,11],['tomb_round',27,10],['tomb_broken',30,11],['candles',27,11],['dead_tree',32,8],['stump',22,13],['tomb_round',45,11],['tomb_cross',47,13],['sarcophagus_open',45,14],['bones',48,14],['dead_tree',47,10],['tomb_round',27,29],['tomb_cross',30,31],['tomb_broken',33,29],['tomb_round',36,31],['fence',28,33],['fence',29,33],['dead_tree',24,32],['skulls',32,32],['tomb_cross',6,29],['tomb_broken',8,31],['dead_tree',6,34],['tomb_round',44,29],['tomb_cross',47,28],['stump',48,31],['bones',45,31],['fence',8,35],['tomb_cross',13,36],['candelabra',26,20],['candelabra',33,25],['moonbeam',17,18],['moonbeam',30,25],['moonbeam',38,17],['moonbeam',46,14],['torch',13,30],['torch',24,18],['torch',34,23],['torch',44,21],['torch',43,9],['barrel',20,24],['barrel',40,28],['barrel',28,13],['urn',12,17],['urn',21,17],['urn',34,32],['crate',47,32],['crate',7,36],['urn',8,37]]);
  p.pack([17,17,4],[28,12,3],[31,28,4],[46,24,3]);out.push(p.done())}
  // 5. A passage worn through solid rock, with burial pockets.
  {const p=piece('The Winding Ossuary','path',50,46,55);
  p.poly([[6,43],[2,36],[4,26],[1,18],[6,8],[15,4],[24,6],[33,2],[44,5],[48,14],[46,24],[49,33],[44,42],[33,45],[22,42],[14,45]],'#');
  const way=[[13,42],[13,35],[22,32],[34,35],[40,29],[34,22],[22,23],[12,20],[13,12],[24,11],[36,12],[39,4]];
  p.line(way,5.4,'.','#').disc(13,36,4.2,'.','#').disc(38,32,4.6,'.','#').disc(11,16,4.6,'.','#').disc(37,12,4.4,'.','#').disc(23,23,3.9,'.','#');
  p.line([[22,32],[24,38]],4,'.','#').disc(25,38.5,3.2,'.','#').line([[23,23],[27,17.5]],3,'.','#').disc(28,17.5,2.4,'.','#');
  p.socket('s',12,44,13,38).socket('n',39,1,38,10).socket('e',48,32,40,32).socket('w',1,17,9,17);
  p.poly([[34,30],[38,31],[37,34],[34,33]],'~','.').poly([[19,10],[23,12],[21,13.5],[18,12.5]],'~','.').nibble(60,'#');
  p.disc(13,36,2.4,'*','.').crack(120);
  p.put([['sarcophagus',22,38],['sarcophagus_open',25,37],['candles',24,39],['bones',26,39],['skulls',27,38],['altar',27,17],['candles',27,18],['knight',10,34],['knight',16,37],['skulls',10,37],['bookshelf',40,30],['bones',39,33],['skulls',41,34],['candelabra',41,32],['sarcophagus',8,14],['bones',8,17],['candles',10,13],['skulls',13,18],['angel',22,21],['candles',21,22],['candles',24,22],['tomb_broken',39,14],['rubble',38,15],['knight',34,10],['knight',40,10],['rubble',29,34],['skulls',28,32],['bones',32,23],['rubble',17,21],['bones',29,11],['rubble',18,31],['moonbeam',13,36],['moonbeam',23,24],['moonbeam',37,12],['moonbeam',11,16],['torch',15,33],['torch',25,31],['torch',37,28],['torch',25,24],['torch',13,14],['torch',34,13],['barrel',27,35],['barrel',30,23],['barrel',26,12],['urn',23,40],['urn',24,40],['crate',29,18],['urn',28,16],['urn',42,33],['crate',8,18]]);
  p.pack([24,33,3],[38,29,4],[23,24,3],[12,16,4],[36,12,3]);out.push(p.done())}
  // 6. Side path: a tomb to plunder.
  {const p=piece('The Sealed Tomb','side',32,30,66,{reward:['tomb',15,9]});
  p.poly([[5,24],[3,17],[7,12],[6,7],[12,4],[21,4],[26,8],[25,14],[28,19],[24,25],[15,27],[10,27]]);
  p.poly([[7,17],[10,15],[11,18],[8,20]],'~').poly([[21,16],[24,15],[24,19],[21,20]],'~');
  p.socket('s',16,28,16,24).socket('w',1,21,6,21).socket('e',30,21,25,21).nibble(220);
  p.walls(5,27,3,12,3).line([[16,27],[16,11]],2.3,',','.').poly([[12,8],[20,8],[21,13],[11,13]],'*','.,').crack(45);
  p.put([['sarcophagus',15,9],['candelabra',13,9],['candelabra',18,9],['knight',11,11],['knight',20,11],['skulls',14,10],['bones',18,11],['candles',12,13],['candles',20,13],['angel',13,21],['angel',19,21],['bones',8,22],['rubble',23,22],['moonbeam',16,13],['torch',12,16],['torch',20,16],['urn',9,9],['urn',10,8],['urn',22,8],['crate',23,9],['crate',23,10],['barrel',22,23]]);
  p.pack([16,15,4],[17,21,2]);out.push(p.done())}
  // 7. Side path: a shrine hanging over the drop.
  {const p=piece('The Hanging Shrine','side',30,28,77,{reward:['shrine',15,10]});
  p.poly([[7,15],[6,9],[11,5],[19,4],[24,9],[23,15],[17,18],[12,18]]).poly([[12,21],[18,20],[21,24],[16,26],[10,25]]).line([[15,17],[15,22]],3,'=','~#');
  p.socket('s',15,26,15,23).socket('w',1,14,9,13).socket('e',28,11,21,11).nibble(150);
  p.walls(6,25,3,9,2).disc(15.5,11,4.2,'*','.').crack(30);
  p.put([['candles',12,9],['candles',18,9],['candelabra',11,12],['candelabra',19,12],['angel',12,7],['angel',18,7],['dead_tree',21,9],['tomb_cross',9,10],['tomb_round',8,12],['skulls',10,14],['stump',20,15],['bones',17,23],['rubble',12,23],['moonbeam',15,13],['torch',13,15],['torch',17,15],['urn',9,8],['urn',22,12]]);
  p.pack([15,14,4]);out.push(p.done())}
  // 8. The way to the boss. The door is two tiles wide in the north wall.
  {const p=piece("The Warden's Gate",'gate',48,36,88,{door:[25,4],merchant:[30,8]});
  p.poly([[16,31],[8,28],[4,21],[9,17],[13,9],[17,5],[34,5],[38,10],[36,16],[43,19],[44,26],[36,30],[27,28],[22,33]]);
  p.poly([[10,21],[15,18],[18,22],[14,26]],'~').poly([[32,21],[38,20],[39,25],[34,26]],'~');
  p.socket('s',19,34,20,29).socket('e',46,23,41,23).socket('w',1,23,7,23).nibble(300);
  p.poly([[13,0],[38,0],[38,5],[13,5]],'#').walls(8,42,4,18,3);p.poly([[17,5],[34,5],[34,9],[17,9]],'.');
  p.set(25,4,'.');p.set(26,4,'.');
  p.line([[20,33],[22,27],[26,21],[26,5]],2.4,',','.').poly([[22,12],[30,12],[30,17],[22,17]],'*','.,').crack(80);
  for(const[c,r]of[[18,11],[32,11]])for(const[a,b]of[[0,0],[1,0],[0,1],[1,1]])p.set(c+a,r+b,'P');
  p.put([['banner',22,4],['banner',29,4],['banner',19,4],['banner',32,4],['knight',23,6],['knight',28,6],['candelabra',21,6],['candelabra',30,6],['knight',20,16],['knight',32,16],['skulls',18,8],['bones',32,8],['candles',23,11],['candles',29,11],['angel',19,21],['candles',20,22],['sarcophagus_open',28,24],['bones',30,25],['rubble',24,27],['tomb_broken',7,20],['dead_tree',40,21],['stump',14,26],['skulls',41,25],['rubble',17,28],['moonbeam',26,15],['moonbeam',14,22],['moonbeam',36,23],['torch',21,9],['torch',31,9],['torch',22,20],['torch',30,20],['barrel',16,13],['barrel',34,17],['urn',18,6],['urn',33,6],['crate',6,24],['crate',39,27],['urn',40,27]]);
  p.pack([26,14,4],[23,25,3],[33,19,3]);out.push(p.done())}
  return out;
}
