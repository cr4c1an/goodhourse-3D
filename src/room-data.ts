/* 房间模拟数据。作息用分钟计，跨房间移动及外出时间不计入停留。 */
(function () {
  const HV = window.HV;
  const zones = [
    ['LIVING', 1, 0.9], ['DINING', 1, -0.3], ['KITCHEN', 1, 0.2],
    ['BATH1', 1, -0.4], ['BEDROOM1', 1, 0.7],
    ['STUDY', 2, -0.6], ['BEDROOM2', 2, 0.5], ['MASTER', 2, 1.0], ['BATH2', 2, -0.6]
  ].map(function ([id, floor, sun]) {
    const room = { ...HV.ROOMS[id], id, floor, sun };
    // 客餐厅的布置包络含公共过道，分布图中扣除楼梯与玄关。
    if (id === 'DINING' || id === 'LIVING') room.x1 = -1.42;
    room.name = room.label.slice(2);
    return room;
  });

  // 三位居民各自的 [开始分钟, 结束分钟, 房间, 相对横坐标, 相对纵坐标]。
  const routines: [number, number, string, number, number][][] = [
    [
      [300, 390, 'MASTER', .55, .52], [395, 415, 'BATH2', .38, .65],
      [420, 450, 'KITCHEN', .42, .38], [451, 475, 'DINING', .62, .46],
      [900, 1055, 'LIVING', .78, .53], [1060, 1100, 'KITCHEN', .68, .52], [1105, 1145, 'DINING', .62, .46],
      [1150, 1220, 'LIVING', .35, .58], [1225, 1260, 'STUDY', .48, .37]
    ], [
      [300, 410, 'MASTER', .55, .17], [415, 438, 'BATH1', .5, .42],
      [440, 470, 'DINING', .29, .46], [480, 690, 'STUDY', .56, .56],
      [700, 725, 'KITCHEN', .61, .42], [730, 760, 'DINING', .4, .38],
      [770, 815, 'LIVING', .68, .34], [830, 1040, 'STUDY', .56, .56],
      [1045, 1085, 'LIVING', .36, .42], [1090, 1140, 'DINING', .32, .47],
      [1145, 1180, 'KITCHEN', .33, .45], [1185, 1260, 'LIVING', .63, .63]
    ], [
      [300, 417, 'BEDROOM2', .55, .55], [419, 435, 'BATH2', .54, .65],
      [440, 470, 'DINING', .49, .65], [1000, 1045, 'LIVING', .47, .43],
      [1050, 1105, 'BEDROOM2', .29, .33], [1110, 1147, 'DINING', .49, .65],
      [1150, 1210, 'LIVING', .47, .46], [1215, 1235, 'BATH1', .56, .32],
      [1240, 1260, 'BEDROOM2', .5, .45]
    ]
  ];

  function visits(id, from, to) {
    const points = [];
    // 运行时使用避障后的真实落脚点。离线户型检查不载入人物，按原作息做时间校验。
    if (HV.residents?.days.length) {
      const zone = zones.find(z => z.id === id);
      for (const day of HV.residents.days) {
        for (const slot of day) {
          if (slot.room !== id) continue;
          const minutes = Math.min(to, slot.to) - Math.max(from, slot.from);
          if (minutes <= 0) continue;
          const x = (slot.point[0] - zone.x0) / (zone.x1 - zone.x0);
          const z = (slot.point[2] - zone.z0) / (zone.z1 - zone.z0);
          points.push({ x, z, minutes });
        }
      }
      return points;
    }
    for (const day of routines) {
      for (const [start, end, room, x, z] of day) {
        if (room !== id) continue;
        const minutes = Math.min(to, end) - Math.max(from, start);
        if (minutes > 0) points.push({ x, z, minutes });
      }
    }
    return points;
  }

  // 相对整屋基准的演示模型，非传感器实测。厨房、卫浴的扰动随最近半小时的使用率变化。
  function read(zone, comfort, ac, from) {
    const now = Math.round(comfort.hour * 60);
    const points = visits(zone.id, from, now);
    const sum = list => list.reduce((n, p) => n + p.minutes, 0);
    const usage = Math.min(1, sum(visits(zone.id, now - 30, now)) / 30);
    const kitchen = zone.id === 'KITCHEN', bath = zone.id.startsWith('BATH');
    const closed = ac ? .65 : 1;
    const air = closed - (comfort.winOpen ? (closed - .35) * comfort.opening : 0);
    const sun = zone.sun * comfort.dayFactor * (comfort.shade ? 0.4 : 1);
    return {
      temp: comfort.temp + 1.9 * sun + (zone.floor - 1) * 0.5 + usage * (kitchen ? 2 : 0.6) * air,
      humidity: comfort.hum - 3 * sun + (bath ? 9 : 0) + usage * (bath ? 16 : kitchen ? 8 : 2) * air,
      pm: 5 + air * (9 + (kitchen ? 8 : 0) + usage * (kitchen ? 32 : 6)),
      activity: sum(points), points
    };
  }

  function averagePM(comfort, ac) {
    const sum = zones.reduce((n, zone) => n + read(zone, comfort, ac, 300).pm, 0);
    return Math.round(sum / zones.length);
  }

  HV.roomData = { routines, zones, visits, read, averagePM };
})();
