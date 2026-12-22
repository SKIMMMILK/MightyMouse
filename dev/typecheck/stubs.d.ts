declare module "react" {
  export type ReactNode = any;
  export type CSSProperties = Record<string, any>;
  export type FC<P = {}> = (props: P) => any;
  export type PointerEvent<T = Element> = { button: number; buttons: number; clientX: number; clientY: number; pointerId: number; pointerType: string; currentTarget: T; target: EventTarget; preventDefault(): void; stopPropagation(): void };
  export type ComponentProps<T> = T extends (p: infer P) => any ? P : any;
  export type MutableRef<T> = { current: T };
  export class Component<P = any, S = any> { props: P; state: S; setState(s: any): void; constructor(p: P); render(): any; }
  export function createElement(t: any, p?: any, ...c: any[]): any;
  export type ReactElement<P = any> = { type: any; props: P; key: any };
  export const Children: { toArray(c: any): any[] };
  export function cloneElement(e: any, p?: any, ...c: any[]): any;
  export function isValidElement(e: any): e is ReactElement;
  export const Fragment: any;
  export function createContext<T>(v: T): { Provider: any; Consumer: any; __v?: T };
  export function useContext<T>(c: { __v?: T }): T;
  export function useState<T>(v: T | (() => T)): [T, (v: T | ((p: T) => T)) => void];
  export function useEffect(f: () => void | (() => void), d?: any[]): void;
  export function useLayoutEffect(f: () => void | (() => void), d?: any[]): void;
  export function useRef<T = any>(v: T): { current: T };
  export function useRef<T = any>(v: T | null): { current: T | null };
  export function useRef<T = undefined>(): { current: T | undefined };
}
declare module "react-dom" { export function createPortal(c: any, t: any): any; }
declare module "react/jsx-runtime" { export const jsx: any; export const jsxs: any; export const Fragment: any; }
declare module "@decky/api" {
  export function addEventListener<T extends any[] = any[]>(n: string, f: (...a: T) => void): any;
  export function removeEventListener(n: string, f: any): void;
  export function callable<A extends any[], R>(n: string): (...a: A) => Promise<R>;
  export function definePlugin(f: () => any): any;
  export const routerHook: { addGlobalComponent(n: string, c: any): void; removeGlobalComponent(n: string): void };
  export const toaster: { toast(t: { title: any; body: any; duration?: number }): void };
}
declare module "@decky/ui" {
  export const ButtonItem: (p: any) => any; export const DropdownItem: (p: any) => any; export const Navigation: any;
  export const PanelSection: (p: any) => any; export const PanelSectionRow: (p: any) => any; export const Router: any;
  export const SliderField: (p: any) => any; export const DialogButton: (p: any) => any; export const Focusable: (p: any) => any; export const Field: (p: any) => any; export const staticClasses: any; export const TextField: (p: any) => any; export const ToggleField: (p: any) => any;
}
declare namespace JSX { interface IntrinsicElements { [k: string]: any } interface IntrinsicAttributes { key?: any } interface Element {} interface ElementChildrenAttribute { children: {} } }

declare module "react-icons/fa" { const x: any; export const FaArrowLeft: any, FaBell: any, FaBolt: any, FaCog: any, FaDownload: any, FaHome: any, FaImage: any, FaMusic: any, FaPlug: any, FaPowerOff: any, FaQuestionCircle: any, FaShoppingCart: any, FaSteam: any, FaThLarge: any, FaUserFriends: any, FaHeadphones: any, FaSearchPlus: any, FaUniversalAccess: any; export default x; }
