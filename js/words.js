/* 原创题库。图元格式：[形状, x, y, 大小, 角度]，顺序为先主体后特征。
   第 1 轮为两组样例、每词一套原型；第 3、4 轮再补第二套原型与其余词组。 */
(function (root) {
  'use strict';
  const GROUPS = [
    { id: 'yard', name: '院子内外', words: [
      { name: '房子', protos: [[['rect', 3, 4.5, 4, 0], ['tri', 3, 1.7, 4, 0], ['rect', 3, 5.2, 1, 90], ['circle', 4.3, 4.3, 1, 0]]] },
      { name: '大树', protos: [[['line', 3, 4.5, 3, 90], ['circle', 3, 1.5, 3, 0], ['circle', 1.5, 2.5, 2, 0], ['circle', 4.5, 2.5, 2, 0], ['line', 3, 6, 3, 0]]] },
      { name: '太阳', protos: [[['circle', 3, 3, 3, 0], ['line', 3, 0.7, 1, 90], ['line', 3, 5.3, 1, 90], ['line', 0.7, 3, 1, 0], ['line', 5.3, 3, 1, 0], ['arc', 3, 3.6, 1, 180]]] },
      { name: '雪人', protos: [[['circle', 3, 4.5, 3, 0], ['circle', 3, 2, 2, 0], ['rect', 3, 0.6, 2, 0], ['line', 1, 3.5, 2, 45], ['line', 5, 3.5, 2, 135]]] },
      { name: '汽车', protos: [[['rect', 3, 3.5, 5, 0], ['circle', 1.5, 5, 2, 0], ['circle', 4.5, 5, 2, 0], ['arc', 3, 1.25, 3, 0]]] },
      { name: '风筝', protos: [[['tri', 3, 1.2, 3, 0], ['tri', 3, 3.6, 3, 180], ['line', 3, 2.4, 3, 0], ['line', 3, 5.4, 1, 90], ['arc', 3.5, 5.7, 1, 180]]] }
    ] },
    { id: 'shore', name: '雨天水边', words: [
      { name: '帆船', protos: [[['arc', 3, 4.8, 4, 180], ['line', 3, 3.8, 4, 0], ['line', 3, 2, 4, 90], ['tri', 4, 2.2, 2, 0]]] },
      { name: '轮船', protos: [[['rect', 3, 4.2, 5, 0], ['rect', 3, 1.8, 3, 0], ['rect', 3, 0.5, 1, 90], ['circle', 1.5, 4.2, 1, 0], ['circle', 3, 4.2, 1, 0], ['circle', 4.5, 4.2, 1, 0]]] },
      { name: '小鱼', protos: [[['circle', 2.3, 3, 4, 0], ['tri', 5, 3, 2, 270], ['circle', 1.4, 2.4, 1, 0], ['arc', 2.6, 3.7, 1, 180]]] },
      { name: '灯塔', protos: [[['rect', 3, 4, 4, 90], ['tri', 3, 1.2, 3, 0], ['line', 0.8, 1.5, 1, 0], ['line', 5.2, 1.5, 1, 0], ['line', 3, 3.5, 2, 0]]] },
      { name: '雨伞', protos: [[['arc', 3, 1.8, 5, 0], ['line', 3, 3, 5, 0], ['line', 3, 4, 3, 90], ['arc', 3.5, 5.7, 1, 180]]] },
      { name: '鸭子', protos: [[['arc', 3.7, 4.2, 4, 180], ['circle', 1.8, 2.3, 2, 0], ['line', 3.7, 3.2, 4, 0], ['tri', 0.5, 2.3, 1, 270], ['arc', 4, 4.1, 2, 180]]] }
    ] }
  ];
  const api = { GROUPS };
  root.QH = Object.assign(root.QH || {}, { words: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
