/* 自由行走与原有环绕共用相机。平移时一起移动观察点和目标点，转头时只移动目标点。 */
(function () {
  const T = THREE, HV = window.HV;

  HV.createWalk = function (cancelFlight) {
    const { camera, controls, renderer } = HV.app;
    const canvas = renderer.domElement, button = document.getElementById('btnWalk');
    const gallery = document.getElementById('gallery');
    const orbitLimit = controls.maxPolarAngle;
    const keys = new Set();
    const delta = new T.Vector3(), look = new T.Euler(0, 0, 0, 'YXZ');
    const help = 'WASD 移动　左拖转头　Q 降 E 升　Shift 加速　Esc 退出';
    let active = false, fast = false, drag = null;

    function clear() {
      keys.clear();
      fast = false;
      drag = null;
    }

    function set(on) {
      if (active === on) return;
      active = on;
      clear();
      if (on) {
        cancelFlight();
        controls.autoRotate = false;
        document.getElementById('btnTour').classList.remove('active');
        // 消耗上一次环绕的惯性，但保留用户按键时看到的机位。
        const pos = camera.position.clone(), target = controls.target.clone();
        controls.enableDamping = false;
        controls.update();
        camera.position.copy(pos);
        controls.target.copy(target);
        controls.update();
        controls.maxPolarAngle = Math.PI * .98;
        HV.ui.toast(help, 3200);
      } else {
        const toast = document.getElementById('toast');
        if (toast.textContent === help) toast.classList.remove('show');
      }
      controls.enableDamping = !on;
      controls.enableRotate = controls.enableZoom = !on;
      controls.mouseButtons.LEFT = on ? null : T.MOUSE.ROTATE;
      button.classList.toggle('active', on);
      button.setAttribute('aria-pressed', on);
      document.body.classList.toggle('walking', on);
    }

    button.onclick = () => set(!active);
    document.addEventListener('keydown', e => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.isComposing ||
          (e.target as HTMLElement).matches('input, select, textarea') || (e.target as HTMLElement).isContentEditable ||
          HV.themes.active === 'map' || gallery.classList.contains('open')) return;
      if (e.key === 'Escape') return set(false);
      if (/^Key[WASDQE]$/.test(e.code)) {
        e.preventDefault();
        set(true);
        keys.add(e.code);
      }
      fast = e.shiftKey;
    }, true);
    document.addEventListener('keyup', e => { keys.delete(e.code); fast = e.shiftKey; });
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', clear);
    document.addEventListener('focusin', e => {
      if ((e.target as HTMLElement).matches('input, select, textarea') || (e.target as HTMLElement).isContentEditable) clear();
    });

    function move(v) {
      v.y = Math.max(v.y, -.2 - camera.position.y);
      camera.position.add(v);
      controls.target.add(v);
    }

    function update(dt) {
      // 仰视时退出行走也不跳镜头，回到俯视后恢复原来的环绕限制。
      if (!active && controls.maxPolarAngle > orbitLimit) {
        controls.maxPolarAngle = Math.max(orbitLimit, controls.getPolarAngle());
      }
      if (!keys.size) return;
      if (gallery.classList.contains('open')) return clear();
      const x = +keys.has('KeyD') - +keys.has('KeyA');
      const y = +keys.has('KeyE') - +keys.has('KeyQ');
      const z = +keys.has('KeyS') - +keys.has('KeyW');
      // 只取水平朝向，低头前进不会钻入地板。室外远景按离建筑的距离加快移动。
      const p = camera.position;
      const { X1, ZF, ROOF } = HV.house.size;
      const outside = Math.max(0, Math.abs(p.x) - X1, Math.abs(p.z) - ZF, p.y - ROOF);
      const speed = (1.65 + Math.min(4, outside * .4)) * (fast ? 2.5 : 1);
      delta.set(x, y, z).normalize().applyAxisAngle(camera.up, controls.getAzimuthalAngle());
      move(delta.multiplyScalar(speed * dt));
    }

    // OrbitControls 继续负责指针捕获和右键平移。点击构件仍由 main.js 处理。
    canvas.addEventListener('pointerdown', e => {
      if (active && e.button === 0) drag = e;
    });
    canvas.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.pointerId || !(e.buttons & 1)) return;
      const k = camera.fov * Math.PI / (180 * canvas.clientHeight);
      look.setFromQuaternion(camera.quaternion);
      look.y -= (e.clientX - drag.clientX) * k;
      look.x = T.MathUtils.clamp(look.x - (e.clientY - drag.clientY) * k, -1.48, 1.48);
      drag = e;
      const distance = camera.position.distanceTo(controls.target);
      delta.set(0, 0, -distance).applyEuler(look);
      controls.target.copy(camera.position).add(delta);
      controls.update();
    });
    canvas.addEventListener('lostpointercapture', () => { drag = null; });
    canvas.addEventListener('wheel', e => {
      if (!active || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const dy = e.deltaMode ? e.deltaY * 16 : e.deltaY;
      move(camera.getWorldDirection(delta).multiplyScalar(T.MathUtils.clamp(-dy * .003, -.6, .6)));
    }, { passive: false });

    return { update, exit: () => set(false) };
  };
})();
