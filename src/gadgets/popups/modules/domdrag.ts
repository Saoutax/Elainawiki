interface DragState {
    root: HTMLElement;
    hmode: boolean;
    vmode: boolean;
    dragging: boolean;
    lastMouseX: number;
    lastMouseY: number;
}

export class Drag {
    startCondition: ((e: MouseEvent) => boolean) | null = null;
    endHook: ((x: number, y: number) => void) | null = null;
    private state: DragState | null = null;
    private readonly handleMouseMove = (moveEv: MouseEvent): void => {
        this.drag(moveEv);
    };
    private readonly handleMouseUp = (): void => {
        this.end();
    };

    init(handle: HTMLElement, root?: HTMLElement): void {
        const targetRoot = root ?? handle;
        if (Number.isNaN(Number.parseInt(targetRoot.style.left, 10))) {
            targetRoot.style.left = '0px';
        }
        if (Number.isNaN(Number.parseInt(targetRoot.style.top, 10))) {
            targetRoot.style.top = '0px';
        }

        const state: DragState = {
            root: targetRoot,
            hmode: true,
            vmode: true,
            dragging: false,
            lastMouseX: 0,
            lastMouseY: 0,
        };
        this.state = state;

        handle.addEventListener('mousedown', (e: MouseEvent): void => {
            if (!this.state || (this.startCondition && !this.startCondition(e))) {
                return;
            }
            e.preventDefault();
            this.state.lastMouseX = e.clientX;
            this.state.lastMouseY = e.clientY;
            this.state.dragging = true;

            document.addEventListener('mousemove', this.handleMouseMove);
            document.addEventListener('mouseup', this.handleMouseUp);
        });
    }

    private drag(e: MouseEvent): void {
        const state = this.state;
        if (!state) {
            return;
        }
        const y =
            Number.parseInt(state.vmode ? state.root.style.top : state.root.style.bottom, 10) || 0;
        const x =
            Number.parseInt(state.hmode ? state.root.style.left : state.root.style.right, 10) || 0;
        const nx = x + (e.clientX - state.lastMouseX) * (state.hmode ? 1 : -1);
        const ny = y + (e.clientY - state.lastMouseY) * (state.vmode ? 1 : -1);

        state.root.style[state.hmode ? 'left' : 'right'] = `${nx}px`;
        state.root.style[state.vmode ? 'top' : 'bottom'] = `${ny}px`;
        state.lastMouseX = e.clientX;
        state.lastMouseY = e.clientY;
    }

    private end(): void {
        const state = this.state;
        if (!state) {
            return;
        }
        document.removeEventListener('mousemove', this.handleMouseMove);
        document.removeEventListener('mouseup', this.handleMouseUp);
        state.dragging = false;
        if (this.endHook) {
            const x = Number.parseInt(state.root.style[state.hmode ? 'left' : 'right'], 10) || 0;
            const y = Number.parseInt(state.root.style[state.vmode ? 'top' : 'bottom'], 10) || 0;
            this.endHook(x, y);
        }
    }
}
