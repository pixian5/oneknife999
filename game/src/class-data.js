// 0.10.45：仅供 Node 单测/平衡模拟同步读取三职业完整配置。
// 运行时入口不 import 本文件；网页只按当前职业动态加载 classes/*.js。
import { CLASSES } from "./config.js";
import warrior from "./classes/warrior.js";
import mage from "./classes/mage.js";
import taoist from "./classes/taoist.js";

const CLASS_DATA = { warrior, mage, taoist };
for (const [id, data] of Object.entries(CLASS_DATA)) Object.assign(CLASSES[id], data);

export { CLASSES };
export default CLASS_DATA;
