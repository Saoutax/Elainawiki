interface DragState {
    root: HTMLElement;
    hmode: boolean;
    vmode: boolean;
    dragging: boolean;
    lastMouseX: number;
    lastMouseY: number;
    prevOnMouseMove: ((this: GlobalEventHandlers, ev: MouseEvent) => unknown) | null;
}

export class Drag {
    startCondition: ((e: MouseEvent) => boolean) | null = null;
    endHook: ((x: number, y: number) => void) | null = null;
    private state: DragState | null = null;

    init(handle: HTMLElement, root?: HTMLElement): void {
        const targetRoot = root ?? handle;
        if (Number.isNaN(parseInt(targetRoot.style.left, 10))) {
            targetRoot.style.left = '0px';
        }
        if (Number.isNaN(parseInt(targetRoot.style.top, 10))) {
            targetRoot.style.top = '0px';
        }

        const state: DragState = {
            root: targetRoot,
            hmode: true,
            vmode: true,
            dragging: false,
            lastMouseX: 0,
            lastMouseY: 0,
            prevOnMouseMove: null,
        };
        this.state = state;

        handle.onmousedown = (e: MouseEvent): boolean => {
            if (!this.state || (this.startCondition && !this.startCondition(e))) {
                return true;
            }
            this.state.lastMouseX = e.clientX;
            this.state.lastMouseY = e.clientY;
            this.state.prevOnMouseMove = document.onmousemove;
            this.state.dragging = true;

            document.onmousemove = (moveEv: MouseEvent): boolean => this.drag(moveEv);
            document.onmouseup = (): void => this.end();
            return false;
        };
    }

    private drag(e: MouseEvent): boolean {
        const state = this.state;
        if (!state) {
            return false;
        }
        const y = parseInt(state.vmode ? state.root.style.top : state.root.style.bottom, 10) || 0;
        const x = parseInt(state.hmode ? state.root.style.left : state.root.style.right, 10) || 0;
        const nx = x + (e.clientX - state.lastMouseX) * (state.hmode ? 1 : -1);
        const ny = y + (e.clientY - state.lastMouseY) * (state.vmode ? 1 : -1);

        state.root.style[state.hmode ? 'left' : 'right'] = `${nx}px`;
        state.root.style[state.vmode ? 'top' : 'bottom'] = `${ny}px`;
        state.lastMouseX = e.clientX;
        state.lastMouseY = e.clientY;
        return false;
    }

    private end(): void {
        const state = this.state;
        if (!state) {
            return;
        }
        document.onmousemove = state.prevOnMouseMove;
        document.onmouseup = null;
        state.dragging = false;
        if (this.endHook) {
            const x = parseInt(state.root.style[state.hmode ? 'left' : 'right'], 10) || 0;
            const y = parseInt(state.root.style[state.vmode ? 'top' : 'bottom'], 10) || 0;
            this.endHook(x, y);
        }
    }
}
