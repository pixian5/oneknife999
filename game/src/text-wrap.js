// 0.11.89：怪物信息面板（drawMonsterTooltip）此前用 ctx.fillText(intro, x, y, maxWidth) 单行渲染——
// fillText 的第 4 个参数只是「超宽时横向压缩」，不会换行。百图 880 个怪物实例里 818 个介绍 ≥25 字，
// 在 244px 宽面板（可用 222px）上被压到约七成。这里按像素宽断行，超过 maxLines 的一行补省略号。
// measure 由调用方注入（先设好 ctx.font 再测），因此是纯逻辑，可在 Node 里单测。
export function wrapTextLines(measure, text, maxWidth, maxLines = 2) {
  const chars = [
    ...String(text ?? "")
      .replace(/\s+/g, " ")
      .trim()
  ];
  const lines = [];
  for (let i = 0; i < chars.length && lines.length < maxLines;) {
    let line = "";
    // 首字无论多宽都要放，避免死循环；之后超宽才断行。
    while (i < chars.length && (!line || measure(line + chars[i]) <= maxWidth)) line += chars[i++];
    if (lines.length === maxLines - 1 && i < chars.length) {
      // 至少保留一个字：单字就超宽时，削到空只剩一个「…」比溢出更糟。
      let cut = line;
      while (cut.length > 1 && measure(cut + "…") > maxWidth) cut = cut.slice(0, -1);
      lines.push(cut + "…");
      break;
    }
    lines.push(line);
  }
  return lines.length ? lines : [""];
}
