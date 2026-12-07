"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { CheckersBoard, CheckersMove, Mark } from "@/lib/games";

type GameId = "tictactoe" | "checkers" | "gomoku";

type Props = {
  game: GameId;
  ticBoard: Mark[];
  checkersBoard: CheckersBoard;
  checkersSelection: number | null;
  checkersLegalMoves: CheckersMove[];
  gomokuBoard: Mark[];
  disabled: boolean;
  onCellClick: (index: number) => void;
  onUnavailable: () => void;
};

const COLORS = {
  board: "#34315f",
  light: "#c8c0eb",
  dark: "#62598e",
  line: "#aaa0d2",
  red: "#ff6b92",
  blue: "#37315d",
  lime: "#d7ff70",
  yellow: "#ffdf71",
  aqua: "#72e8d2",
};
const GAME_NAMES: Record<GameId, string> = {
  tictactoe: "Tic-tac-toe",
  checkers: "Checkers",
  gomoku: "Gomoku",
};

type BoardScene = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  pieces: THREE.Group;
  markers: THREE.Group;
  hitTargets: THREE.Object3D[];
  requestRender: () => void;
  animatePop: (object: THREE.Object3D) => void;
  animateMove: (object: THREE.Object3D, from: [number, number, number], to: [number, number, number]) => void;
  cancelAnimations: () => void;
  dispose: () => void;
};

type BoardSnapshot = { game: GameId; cells: string[] };

function clearDynamicGroup(group: THREE.Group) {
  for (const child of group.children) {
    child.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      const meshMaterials = Array.isArray(object.material) ? object.material : [object.material];
      meshMaterials.forEach((value) => value.dispose());
    });
  }
  group.clear();
}

export default function GameBoard3D({
  game,
  ticBoard,
  checkersBoard,
  checkersSelection,
  checkersLegalMoves,
  gomokuBoard,
  disabled,
  onCellClick,
  onUnavailable,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BoardScene | null>(null);
  const clickRef = useRef(onCellClick);
  const disabledRef = useRef(disabled);
  const unavailableRef = useRef(onUnavailable);
  const previousBoardRef = useRef<BoardSnapshot | null>(null);

  useEffect(() => {
    clickRef.current = onCellClick;
    disabledRef.current = disabled;
    unavailableRef.current = onUnavailable;
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "high-performance" });
    } catch {
      unavailableRef.current();
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
    renderer.domElement.setAttribute("role", "img");
    renderer.domElement.setAttribute("aria-label", `Interactive 3D ${GAME_NAMES[game]} board. Use the 2D view for keyboard play.`);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    const extent = game === "gomoku" ? 8 : game === "checkers" ? 4.5 : 2.2;
    const target = new THREE.Vector3(0, 0.08, 0);
    const direction = new THREE.Vector3(0, Math.cos(0.56), Math.sin(0.56));
    const corners = [-extent, extent].flatMap((x) =>
      [-extent, extent].flatMap((z) =>
        [-0.35, 0.8].map((y) => new THREE.Vector3(x, y, z))
      )
    );
    const fitCamera = () => {
      let low = extent;
      let high = extent * 10;
      for (let step = 0; step < 24; step += 1) {
        const distance = (low + high) / 2;
        camera.position.copy(target).addScaledVector(direction, distance);
        camera.lookAt(target);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        const fits = corners.every((corner) => {
          const point = corner.clone().project(camera);
          return Math.abs(point.x) <= 0.9 && Math.abs(point.y) <= 0.9;
        });
        if (fits) high = distance;
        else low = distance;
      }
      camera.position.copy(target).addScaledVector(direction, high);
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    };

    const ambient = new THREE.HemisphereLight("#ffffff", "#39315d", 2);
    scene.add(ambient);
    const light = new THREE.DirectionalLight("#fff5d6", 2.3);
    light.position.set(-4, 10, 7);
    scene.add(light);

    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const geometry = <T extends THREE.BufferGeometry>(value: T): T => {
      geometries.add(value);
      return value;
    };
    const material = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => {
      const value = new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true, ...extra });
      materials.add(value);
      return value;
    };
    const addBox = (size: [number, number, number], color: string, position: [number, number, number], rotationY = 0, cellIndex?: number) => {
      const mesh = new THREE.Mesh(geometry(new THREE.BoxGeometry(...size)), material(color));
      mesh.position.set(...position);
      mesh.rotation.y = rotationY;
      if (cellIndex !== undefined) mesh.userData.cellIndex = cellIndex;
      scene.add(mesh);
      return mesh;
    };

    const hitTargets: THREE.Object3D[] = [];
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    if (game === "checkers") {
      addBox([8.5, 0.28, 8.5], COLORS.board, [0, -0.18, 0]);
      const tileGeometry = geometry(new THREE.BoxGeometry(1, 0.12, 1));
      const lightTile = material(COLORS.light);
      const darkTile = material(COLORS.dark);
      for (let row = 0; row < 8; row += 1) {
        for (let column = 0; column < 8; column += 1) {
          const index = row * 8 + column;
          const tile = new THREE.Mesh(tileGeometry, (row + column) % 2 ? darkTile : lightTile);
          tile.position.set(column - 3.5, 0, row - 3.5);
          tile.userData.cellIndex = index;
          scene.add(tile);
          hitTargets.push(tile);
        }
      }
    } else if (game === "tictactoe") {
      addBox([3.8, 0.28, 3.8], COLORS.board, [0, -0.18, 0]);
      const tileGeometry = geometry(new THREE.BoxGeometry(1.14, 0.09, 1.14));
      const tileMaterial = material("#45406f");
      for (let row = 0; row < 3; row += 1) {
        for (let column = 0; column < 3; column += 1) {
          const index = row * 3 + column;
          const tile = new THREE.Mesh(tileGeometry, tileMaterial);
          tile.position.set(column - 1, 0, row - 1);
          tile.userData.cellIndex = index;
          scene.add(tile);
          hitTargets.push(tile);
        }
      }
      for (const offset of [-0.5, 0.5]) {
        addBox([0.09, 0.06, 3.18], COLORS.lime, [offset, 0.1, 0]);
        addBox([3.18, 0.06, 0.09], COLORS.lime, [0, 0.1, offset]);
      }
    } else {
      addBox([15.8, 0.36, 15.8], COLORS.board, [0, -0.2, 0]);
      const gridMaterial = material(COLORS.line);
      for (let index = 0; index < 15; index += 1) {
        const offset = index - 7;
        const horizontal = new THREE.Mesh(geometry(new THREE.BoxGeometry(14, 0.045, 0.045)), gridMaterial);
        horizontal.position.set(0, 0.01, offset);
        scene.add(horizontal);
        const vertical = new THREE.Mesh(geometry(new THREE.BoxGeometry(0.045, 0.045, 14)), gridMaterial);
        vertical.position.set(offset, 0.01, 0);
        scene.add(vertical);
      }
      const targetGeometry = geometry(new THREE.BoxGeometry(0.48, 0.08, 0.48));
      const targetMaterial = material(COLORS.board, { transparent: true, opacity: 0.001, depthWrite: false });
      for (let row = 0; row < 15; row += 1) {
        for (let column = 0; column < 15; column += 1) {
          const index = row * 15 + column;
          const target = new THREE.Mesh(targetGeometry, targetMaterial);
          target.position.set(column - 7, 0.06, row - 7);
          target.userData.cellIndex = index;
          scene.add(target);
          hitTargets.push(target);
        }
      }
    }

    const pieces = new THREE.Group();
    const markers = new THREE.Group();
    scene.add(pieces, markers);

    const animations = new Set<(now: number) => boolean>();
    let frameId = 0;
    const requestRender = () => {
      if (frameId) return;
      frameId = requestAnimationFrame((now) => {
        frameId = 0;
        animations.forEach((animate) => {
          if (!animate(now)) animations.delete(animate);
        });
        renderer.render(scene, camera);
        if (animations.size) requestRender();
      });
    };
    const animatePop = (object: THREE.Object3D) => {
      const start = performance.now();
      const baseY = object.position.y;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        object.scale.setScalar(1);
        requestRender();
        return;
      }
      object.scale.setScalar(0.08);
      animations.add((now) => {
        const progress = Math.min(1, (now - start) / 360);
        const eased = 1 - (1 - progress) ** 3;
        object.scale.setScalar(0.08 + eased * 0.92);
        object.position.y = baseY + Math.sin(progress * Math.PI) * 0.32;
        return progress < 1;
      });
      requestRender();
    };
    const animateMove = (object: THREE.Object3D, from: [number, number, number], to: [number, number, number]) => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        object.position.set(...to);
        requestRender();
        return;
      }
      const start = performance.now();
      object.position.set(...from);
      animations.add((now) => {
        const progress = Math.min(1, (now - start) / 420);
        const eased = progress * progress * (3 - 2 * progress);
        object.position.set(
          from[0] + (to[0] - from[0]) * eased,
          from[1] + (to[1] - from[1]) * eased + Math.sin(progress * Math.PI) * 0.42,
          from[2] + (to[2] - from[2]) * eased,
        );
        return progress < 1;
      });
      requestRender();
    };
    const cancelAnimations = () => animations.clear();
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = container;
      if (!width || !height) return;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      fitCamera();
      requestRender();
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    resize();

    const cellAt = (event: PointerEvent): number | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects([...hitTargets, ...pieces.children], true)[0];
      let object: THREE.Object3D | null = hit?.object ?? null;
      while (object && !Number.isInteger(object.userData.cellIndex)) object = object.parent;
      return object ? object.userData.cellIndex as number : null;
    };
    const onPointerDown = (event: PointerEvent) => {
      if (disabledRef.current) return;
      const index = cellAt(event);
      if (index !== null) clickRef.current(index);
    };
    const onPointerMove = (event: PointerEvent) => {
      renderer.domElement.style.cursor = !disabledRef.current && cellAt(event) !== null ? "pointer" : "default";
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);

    const dispose = () => {
      resizeObserver.disconnect();
      cancelAnimationFrame(frameId);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      cancelAnimations();
      clearDynamicGroup(pieces);
      clearDynamicGroup(markers);
      geometries.forEach((value) => value.dispose());
      materials.forEach((value) => value.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
    const boardScene = { renderer, scene, camera, pieces, markers, hitTargets, requestRender, animatePop, animateMove, cancelAnimations, dispose };
    sceneRef.current = boardScene;
    return () => {
      sceneRef.current = null;
      boardScene.dispose();
    };
  }, [game]);

  useEffect(() => {
    const view = sceneRef.current;
    if (!view) return;
    view.cancelAnimations();
    clearDynamicGroup(view.pieces);
    clearDynamicGroup(view.markers);
    const cells = game === "checkers"
      ? checkersBoard.map((piece) => piece ?? "")
      : game === "tictactoe" ? ticBoard : gomokuBoard;
    const previousCells = previousBoardRef.current?.game === game ? previousBoardRef.current.cells : null;
    const newlyPlaced = new Set<number>();
    const checkerMoves = new Map<number, number>();
    if (previousCells) {
      if (game === "checkers") {
        const sources = previousCells.flatMap((piece, index) => piece && !cells[index] ? [index] : []);
        const destinations = cells.flatMap((piece, index) => piece && !previousCells[index] ? [index] : []);
        if (destinations.length === 1) {
          const destination = destinations[0];
          const movedPiece = cells[destination];
          const source = sources.find((index) => previousCells[index].toLowerCase() === movedPiece.toLowerCase());
          if (source !== undefined) checkerMoves.set(destination, source);
          else if (sources.length === 0) newlyPlaced.add(destination);
        }
      } else {
        cells.forEach((mark, index) => {
          if (mark && !previousCells[index]) newlyPlaced.add(index);
        });
      }
    }
    previousBoardRef.current = { game, cells };
    const addPiece = (geometry: THREE.BufferGeometry, color: string, position: [number, number, number], cellIndex: number, rotationY = 0) => {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true }));
      mesh.position.set(...position);
      mesh.rotation.y = rotationY;
      mesh.userData.cellIndex = cellIndex;
      view.pieces.add(mesh);
      return mesh;
    };

    if (game === "checkers") {
      const pieceGeometry = new THREE.CylinderGeometry(0.36, 0.36, 0.2, 8);
      checkersBoard.forEach((piece, index) => {
        if (!piece) return;
        const row = Math.floor(index / 8);
        const column = index % 8;
        const color = piece.toLowerCase() === "r" ? COLORS.red : COLORS.blue;
        const destination: [number, number, number] = [column - 3.5, 0.17, row - 3.5];
        const checker = addPiece(pieceGeometry, color, destination, index);
        const source = checkerMoves.get(index);
        if (source !== undefined) {
          const from: [number, number, number] = [source % 8 - 3.5, 0.17, Math.floor(source / 8) - 3.5];
          view.animateMove(checker, from, destination);
        } else if (newlyPlaced.has(index)) {
          view.animatePop(checker);
        }
        if (piece === "R" || piece === "B") {
          const crownPosition: [number, number, number] = [column - 3.5, 0.32, row - 3.5];
          const crown = addPiece(new THREE.BoxGeometry(0.27, 0.08, 0.27), COLORS.yellow, crownPosition, index);
          const sourceWasKing = source !== undefined && previousCells !== null &&
            previousCells[source] === previousCells[source].toUpperCase();
          if (source !== undefined && sourceWasKing) {
            const from: [number, number, number] = [source % 8 - 3.5, 0.32, Math.floor(source / 8) - 3.5];
            view.animateMove(crown, from, crownPosition);
          } else if (source !== undefined || newlyPlaced.has(index)) {
            view.animatePop(crown);
          }
        }
      });
      if (checkersSelection !== null) {
        const row = Math.floor(checkersSelection / 8);
        const column = checkersSelection % 8;
        const selected = new THREE.Mesh(
          new THREE.BoxGeometry(0.86, 0.035, 0.86),
          new THREE.MeshBasicMaterial({ color: COLORS.yellow, transparent: true, opacity: 0.48 }),
        );
        selected.position.set(column - 3.5, 0.08, row - 3.5);
        view.markers.add(selected);
      }
      checkersLegalMoves
        .filter((move) => move.from === checkersSelection)
        .forEach((move) => {
          const row = Math.floor(move.to / 8);
          const column = move.to % 8;
          const target = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.3), new THREE.MeshStandardMaterial({ color: COLORS.lime, roughness: 1 }));
          target.position.set(column - 3.5, 0.16, row - 3.5);
          view.markers.add(target);
        });
    } else if (game === "tictactoe") {
      const xGeometry = new THREE.BoxGeometry(0.13, 0.14, 0.72);
      const oGeometry = new THREE.TorusGeometry(0.28, 0.085, 4, 12);
      ticBoard.forEach((mark, index) => {
        if (!mark) return;
        const row = Math.floor(index / 3);
        const column = index % 3;
        const x = column - 1;
        const z = row - 1;
        if (mark === "X") {
          const first = addPiece(xGeometry, COLORS.red, [x, 0.16, z], index, Math.PI / 4);
          const second = addPiece(xGeometry, COLORS.red, [x, 0.16, z], index, -Math.PI / 4);
          if (newlyPlaced.has(index)) {
            view.animatePop(first);
            view.animatePop(second);
          }
        } else {
          const ring = addPiece(oGeometry, COLORS.aqua, [x, 0.2, z], index, 0);
          ring.rotation.x = Math.PI / 2;
          if (newlyPlaced.has(index)) view.animatePop(ring);
        }
      });
    } else {
      const stoneGeometry = new THREE.SphereGeometry(0.34, 8, 6);
      gomokuBoard.forEach((mark, index) => {
        if (!mark) return;
        const row = Math.floor(index / 15);
        const column = index % 15;
        const stone = addPiece(stoneGeometry, mark === "X" ? COLORS.red : COLORS.aqua, [column - 7, 0.3, row - 7], index);
        if (newlyPlaced.has(index)) view.animatePop(stone);
      });
    }

    view.requestRender();
  }, [game, ticBoard, checkersBoard, checkersSelection, checkersLegalMoves, gomokuBoard]);

  return <div ref={containerRef} className="board3d board3d-game" />;
}
