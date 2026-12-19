import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SlicedWaves from './SlicedWaves.tsx';

function createMockWebGL2Context() {
  const drawArrays = vi.fn();
  const drawArraysInstanced = vi.fn();
  const noop = vi.fn();

  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    DYNAMIC_DRAW: 0x88e8,
    FLOAT: 0x1406,
    HALF_FLOAT: 0x140b,
    UNSIGNED_BYTE: 0x1401,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    NEAREST: 0x2600,
    CLAMP_TO_EDGE: 0x812f,
    FRAMEBUFFER: 0x8d40,
    COLOR_ATTACHMENT0: 0x8ce0,
    RGBA: 0x1908,
    RGBA16F: 0x881a,
    COLOR_BUFFER_BIT: 0x4000,
    BLEND: 0x0be2,
    ONE: 1,
    TRIANGLE_STRIP: 5,
    TRIANGLES: 4,
    createShader: vi.fn(() => ({})),
    shaderSource: noop,
    compileShader: noop,
    getShaderParameter: vi.fn(() => true),
    deleteShader: noop,
    createProgram: vi.fn(() => ({})),
    attachShader: noop,
    bindAttribLocation: noop,
    linkProgram: noop,
    getProgramParameter: vi.fn(() => true),
    deleteProgram: noop,
    getUniformLocation: vi.fn(() => ({})),
    getExtension: vi.fn(() => null),
    createBuffer: vi.fn(() => ({})),
    bindBuffer: noop,
    bufferData: noop,
    deleteBuffer: noop,
    createVertexArray: vi.fn(() => ({})),
    bindVertexArray: noop,
    deleteVertexArray: noop,
    enableVertexAttribArray: noop,
    vertexAttribPointer: noop,
    vertexAttribDivisor: noop,
    createTexture: vi.fn(() => ({})),
    bindTexture: noop,
    texParameteri: noop,
    texImage2D: noop,
    deleteTexture: noop,
    activeTexture: noop,
    createFramebuffer: vi.fn(() => ({})),
    bindFramebuffer: noop,
    framebufferTexture2D: noop,
    deleteFramebuffer: noop,
    viewport: noop,
    clearColor: noop,
    clear: noop,
    enable: noop,
    disable: noop,
    blendFunc: noop,
    useProgram: noop,
    uniform1i: noop,
    uniform1f: noop,
    uniform2f: noop,
    drawArrays,
    drawArraysInstanced,
  };

  return { gl, drawArrays, drawArraysInstanced };
}

function setVisibilityState(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', {
    value: state,
    configurable: true,
  });
}

function setReducedMotion(reduced: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    value: vi.fn((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? reduced : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
    configurable: true,
    writable: true,
  });
}

describe('SlicedWaves animation loop guards', () => {
  const originalVisibilityDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
  const originalMatchMediaDescriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  let rafSpy: ReturnType<typeof vi.spyOn>;
  let cafSpy: ReturnType<typeof vi.spyOn>;
  let mockContext: ReturnType<typeof createMockWebGL2Context>;

  beforeEach(() => {
    mockContext = createMockWebGL2Context();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((contextId: string) => {
      if (contextId === 'webgl2') {
        return mockContext.gl as unknown as WebGL2RenderingContext;
      }
      return null;
    });
    rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(42);
    cafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    setVisibilityState('visible');
    setReducedMotion(false);
  });

  afterEach(() => {
    if (originalVisibilityDescriptor) {
      Object.defineProperty(document, 'visibilityState', originalVisibilityDescriptor);
    } else {
      Reflect.deleteProperty(document, 'visibilityState');
    }
    if (originalMatchMediaDescriptor) {
      Object.defineProperty(window, 'matchMedia', originalMatchMediaDescriptor);
    } else {
      Reflect.deleteProperty(window, 'matchMedia');
    }
    vi.restoreAllMocks();
  });

  it('starts rAF when visible and pauses it when document becomes hidden', () => {
    render(<SlicedWaves />);

    expect(mockContext.drawArrays).toHaveBeenCalledTimes(1);
    expect(rafSpy).toHaveBeenCalledTimes(1);

    act(() => {
      setVisibilityState('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(cafSpy).toHaveBeenCalledWith(42);
  });

  it('does not start rAF when mounted while document visibilityState is hidden', () => {
    setVisibilityState('hidden');

    render(<SlicedWaves />);

    expect(mockContext.drawArrays).toHaveBeenCalledTimes(1);
    expect(rafSpy).not.toHaveBeenCalled();
  });

  it('renders a static frame without starting rAF when reduced motion is preferred', () => {
    setReducedMotion(true);

    render(<SlicedWaves />);

    expect(mockContext.drawArrays).toHaveBeenCalledTimes(1);
    expect(rafSpy).not.toHaveBeenCalled();
  });
});
