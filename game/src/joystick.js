// 0.11.572：虚拟摇杆从 input.js 迁出成按需懒包。
// 它只在触屏 / 鼠标按住摇杆时需要，首帧不参与；标题 idle 会 modulepreload 预热，
// 首次按住 #joystickPad 时才 import 并绑定 Pointer Events（行为与迁移前逐行一致，若模块加载完成前
// 这次按下还没抬手，会把初始按下事件回放给 down()，不丢第一下拖拽）。
// 摇杆只写入 runtime 的 joystick 状态，实际移动仍在 main.js 的 movePlayer 中统一处理。
import { joystick } from "./runtime.js";

export function setupJoystick(initialEvent = null) {
  const pad = document.getElementById("joystickPad");
  const knob = document.getElementById("joystickKnob");
  if (!pad || !knob) return;
  const deadZone = 0.15; // 死区：偏移比例小于该值视为静止，避免手指微抖导致角色漂移
  let activePointerId = null;
  const apply = (event) => {
    const rect = pad.getBoundingClientRect();
    const limit = rect.width / 2;
    let dx = event.clientX - (rect.left + rect.width / 2);
    let dy = event.clientY - (rect.top + rect.height / 2);
    const length = Math.hypot(dx, dy);
    if (length > limit) {
      dx = (dx / length) * limit;
      dy = (dy / length) * limit;
    }
    const x = dx / limit;
    const y = dy / limit;
    joystick.x = Math.abs(x) < deadZone ? 0 : x;
    joystick.y = Math.abs(y) < deadZone ? 0 : y;
    joystick.active = true;
    knob.style.transform = `translate(${Math.round(dx)}px, ${Math.round(dy)}px)`;
    pad.classList.add("active");
  };
  const release = (event) => {
    if (event.pointerId !== activePointerId) return;
    activePointerId = null;
    joystick.x = 0;
    joystick.y = 0;
    joystick.active = false;
    knob.style.transform = "translate(0, 0)";
    pad.classList.remove("active");
  };
  const down = (event) => {
    if (activePointerId !== null) return;
    activePointerId = event.pointerId;
    pad.setPointerCapture(event.pointerId);
    apply(event);
    event.preventDefault();
  };
  pad.addEventListener("pointerdown", down);
  pad.addEventListener("pointermove", (event) => {
    if (event.pointerId === activePointerId) apply(event);
  });
  pad.addEventListener("pointerup", release);
  pad.addEventListener("pointercancel", release);
  // 懒包加载完成前已按下的那次拖拽：若抬手前模块已就绪，直接回放初始按下，不丢第一下。
  if (initialEvent) down(initialEvent);
}
