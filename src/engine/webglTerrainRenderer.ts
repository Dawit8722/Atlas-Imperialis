import type { VoronoiDualMesh } from './voronoiDualMesh';
import type { TerrainSimulationResult } from './terrainSimulationEngine';
import type { CartographyStyle } from '../types/world';

export interface SmoothTerrainWebGLParams {
  mesh: VoronoiDualMesh;
  sim: TerrainSimulationResult;
  grid: {
    cols: number;
    rows: number;
    cellW: number;
    cellH: number;
    buckets: number[][];
  };
  regionRgb: Float32Array;
  width: number;
  height: number;
  rw: number;
  rh: number;
  seaLevel: number;
  snowline: number;
  packIceActive: boolean;
  oceanStops: [number, [number, number, number]][];
  hatchOcean: boolean;
  themeId: CartographyStyle;
  isDensityMode: boolean;
  isPopulationMode: boolean;
  useUniformThematicBase: boolean;
  /** Signature covering mesh/elevation/river inputs so unchanged GPU textures are reused. */
  geometryKey: string;
  /** Signature covering per-region colors so style switches only re-upload what changed. */
  colorKey: string;
  /** When true, bypasses the software-rasterizer guard (used for automated parity tests). */
  allowSoftware?: boolean;
}

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
void main() {
  gl_Position = vec4(POS[gl_VertexID], 0.0, 1.0);
}
`;

// Single unified MRT pass computing ocean bathymetry, land base color, and 16-bit packed
// land elevation in ONE spatial-grid traversal (halving bucket & region texture fetches).
const UNIFIED_TERRAIN_FRAG_SRC = `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D u_regionPosElev;
uniform sampler2D u_regionRgb;
uniform sampler2D u_bucketMeta;
uniform sampler2D u_bucketIndices;
uniform int u_regionTexW;
uniform int u_indexTexW;
uniform int u_cols;
uniform int u_rows;
uniform float u_cellW;
uniform float u_cellH;
uniform float u_scaleX;
uniform float u_scaleY;
uniform float u_rh;
uniform float u_height;
uniform float u_kernelR2;
uniform float u_seaLevel;

uniform int u_stopCount;
uniform float u_stopPos[6];
uniform vec3 u_stopCol[6];
uniform float u_hatchOcean;
uniform float u_packIceActive;

uniform float u_snowline;
uniform float u_isDensityMode;
uniform float u_isPopulationMode;
uniform float u_useUniformThematicBase;
uniform int u_themeMode; // 0=atlas/relief, 1=parchment, 2=vintage, 3=ink, 4=hand_drawn
uniform float u_grainScale;

layout(location = 0) out vec4 outOcean;
layout(location = 1) out vec4 outLand;
layout(location = 2) out vec4 outElev;

vec4 fetchRegionPosElev(int r) {
  int ry = r / u_regionTexW;
  int rx = r - ry * u_regionTexW;
  return texelFetch(u_regionPosElev, ivec2(rx, ry), 0);
}

vec3 fetchRegionRgb(int r) {
  int ry = r / u_regionTexW;
  int rx = r - ry * u_regionTexW;
  return texelFetch(u_regionRgb, ivec2(rx, ry), 0).rgb;
}

int fetchBucketRegion(int flatIdx) {
  int iy = flatIdx / u_indexTexW;
  int ix = flatIdx - iy * u_indexTexW;
  return int(texelFetch(u_bucketIndices, ivec2(ix, iy), 0).r + 0.5);
}

vec3 fetchBucketMeta(int cx, int cy) {
  return texelFetch(u_bucketMeta, ivec2(cx, cy), 0).rgb;
}

vec3 sampleBathymetry(float depth) {
  float d = clamp(depth, 0.0, 1.0);
  for (int i = 0; i < 5; i++) {
    if (i >= u_stopCount - 1) break;
    float d0 = u_stopPos[i];
    float d1 = u_stopPos[i + 1];
    if (d <= d1) {
      float t = (d - d0) / max(0.0001, d1 - d0);
      return mix(u_stopCol[i], u_stopCol[i + 1], t);
    }
  }
  return u_stopCol[u_stopCount - 1];
}

void main() {
  int px = int(floor(gl_FragCoord.x));
  int py = int(u_rh - 1.0 - floor(gl_FragCoord.y));
  float wx = (float(px) + 0.5) * u_scaleX;
  float wy = (float(py) + 0.5) * u_scaleY;

  int gx = clamp(int(floor(wx / u_cellW)), 0, u_cols - 1);
  int gy = clamp(int(floor(wy / u_cellH)), 0, u_rows - 1);
  int xMin = max(0, gx - 1);
  int xMax = min(u_cols - 1, gx + 1);
  int yMin = max(0, gy - 1);
  int yMax = min(u_rows - 1, gy + 1);

  const float sigmaOcean = 180.0;
  const float sigmaLandColor4 = 1200.0;
  const float sigmaLandElev = 54.0;

  float wOceanSum = 0.0;
  float elevSum = 0.0;
  float wLandSum = 0.0;
  float wElevSum = 0.0;
  vec3 rgbSum = vec3(0.0);
  float landElevSum = 0.0;

  for (int cy = yMin; cy <= yMax; cy++) {
    for (int cx = xMin; cx <= xMax; cx++) {
      vec3 meta = fetchBucketMeta(cx, cy);
      int offset = int(meta.r + 0.5);
      int count = int(meta.g + 0.5);
      for (int i = 0; i < count; i++) {
        int r = fetchBucketRegion(offset + i);
        vec4 pe = fetchRegionPosElev(r);
        float dx = pe.x - wx;
        float dy = pe.y - wy;
        float d2 = dx * dx + dy * dy;
        if (d2 >= u_kernelR2) continue;

        float u = 1.0 - d2 / u_kernelR2;
        float env = u * u * u;
        float e = pe.z;

        float wO = env / (d2 + sigmaOcean);
        wOceanSum += wO;
        elevSum += min(e, u_seaLevel) * wO;

        if (e >= u_seaLevel) {
          float wL = env / (d2 * d2 + sigmaLandColor4);
          wLandSum += wL;
          rgbSum += fetchRegionRgb(r) * wL;
          float wE = env / (d2 + sigmaLandElev);
          wElevSum += wE;
          landElevSum += max(u_seaLevel, e - pe.w) * wE;
        }
      }
    }
  }

  // Expanded 5x5 fallback only when needed; meta.b flags whether a bucket holds any land
  // so deep-ocean warps skip empty land checks immediately.
  if (wOceanSum == 0.0 || wLandSum == 0.0) {
    bool needOcean = wOceanSum == 0.0;
    bool needLand = wLandSum == 0.0;
    int xMin2 = max(0, gx - 2);
    int xMax2 = min(u_cols - 1, gx + 2);
    int yMin2 = max(0, gy - 2);
    int yMax2 = min(u_rows - 1, gy + 2);
    float fallbackR2 = u_kernelR2 * 4.0;
    for (int cy = yMin2; cy <= yMax2; cy++) {
      for (int cx = xMin2; cx <= xMax2; cx++) {
        vec3 meta = fetchBucketMeta(cx, cy);
        if (!needOcean && meta.b < 0.5) continue;
        int offset = int(meta.r + 0.5);
        int count = int(meta.g + 0.5);
        for (int i = 0; i < count; i++) {
          int r = fetchBucketRegion(offset + i);
          vec4 pe = fetchRegionPosElev(r);
          float dx = pe.x - wx;
          float dy = pe.y - wy;
          float d2 = dx * dx + dy * dy;
          if (d2 >= fallbackR2) continue;
          float u = 1.0 - d2 / fallbackR2;
          float env = u * u * u;
          float e = pe.z;
          if (needOcean) {
            float wO = env / (d2 + sigmaOcean);
            wOceanSum += wO;
            elevSum += min(e, u_seaLevel) * wO;
          }
          if (needLand && e >= u_seaLevel) {
            float wL = env / (d2 * d2 + sigmaLandColor4);
            wLandSum += wL;
            rgbSum += fetchRegionRgb(r) * wL;
            float wE = env / (d2 + sigmaLandElev);
            wElevSum += wE;
            // Matches CPU fallback (no riverCarve inside fallback loop)
            landElevSum += e * wE;
          }
        }
      }
    }
  }

  // ---- Ocean output ----
  float smoothOceanE = wOceanSum > 0.0 ? elevSum / wOceanSum : 0.0;
  float rawDepth = clamp((u_seaLevel - smoothOceanE) / max(0.001, u_seaLevel), 0.0, 1.0);
  float n1 = sin(wx * 0.011 + wy * 0.007) * cos(wx * 0.006 - wy * 0.012);
  float n2 = sin(wx * 0.027 - wy * 0.019 + 1.4) * cos(wx * 0.021 + wy * 0.025);
  float n3 = sin(wx * 0.058 + wy * 0.049 + 2.9) * 0.5;
  float shelfWarp = n1 * 0.55 + n2 * 0.30 + n3 * 0.15;
  float warpEnvelope = sin(min(1.0, rawDepth * 1.15) * 3.141592653589793);
  float basePow = rawDepth <= 0.0 ? 0.0 : pow(rawDepth, 0.88 + n1 * 0.16);
  float warpedDepth = clamp(basePow + shelfWarp * 0.22 * (0.28 + warpEnvelope * 0.72), 0.0, 1.0);

  vec3 oCol = sampleBathymetry(warpedDepth);
  float seaGrain = n2 * 4.5 + n3 * 3.0;
  oCol.r = clamp(oCol.r + seaGrain * 0.75, 0.0, 255.0);
  oCol.g = clamp(oCol.g + seaGrain * 0.90, 0.0, 255.0);
  oCol.b = clamp(oCol.b + seaGrain, 0.0, 255.0);

  if (u_hatchOcean > 0.5 && (py % 3) == 0) {
    float hatchRipple = sin(float(px) * 0.35 + float(py) * 0.9) * 3.5;
    oCol = clamp(oCol - vec3(hatchRipple), 0.0, 255.0);
  }

  float coldThresholdY = u_height * 0.36;
  if (u_packIceActive > 0.5 && wy < coldThresholdY && rawDepth < 0.36) {
    float latFactor = clamp((coldThresholdY - wy) / (coldThresholdY * 0.45), 0.0, 1.0);
    float shelfFactor = clamp((0.36 - rawDepth) / 0.22, 0.0, 1.0);
    float iceMix = latFactor * shelfFactor * 0.85;
    oCol = mix(oCol, vec3(222.0, 236.0, 245.0), iceMix);
  }
  outOcean = vec4(floor(oCol + 0.5) / 255.0, 1.0);

  // ---- Land output ----
  if (wLandSum <= 0.0) {
    outLand = vec4(218.0 / 255.0, 210.0 / 255.0, 192.0 / 255.0, 1.0);
    outElev = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec3 lCol = rgbSum / wLandSum;
  float smoothLandE = wElevSum > 0.0 ? landElevSum / wElevSum : 0.0;

  if (u_isDensityMode < 0.5 && u_useUniformThematicBase < 0.5) {
    float elevShade = clamp((smoothLandE - 0.44) * 28.0, -12.0, 14.0);
    lCol += vec3(elevShade * 0.7, elevShade * 0.55, elevShade * 0.4);

    float snowStart = u_snowline - 0.045;
    float snowEnd = u_snowline + 0.035;
    float screeStart = snowStart - 0.085;
    if (smoothLandE > screeStart && smoothLandE <= snowStart) {
      float tScree = clamp((smoothLandE - screeStart) / 0.085, 0.0, 1.0);
      float sT = tScree * tScree * (3.0 - 2.0 * tScree) * 0.52;
      lCol = mix(lCol, vec3(152.0, 146.0, 138.0), sT);
    }
    if (smoothLandE > snowStart) {
      float tSnow = clamp((smoothLandE - snowStart) / max(0.0001, snowEnd - snowStart), 0.0, 1.0);
      float smoothT = tSnow * tSnow * (3.0 - 2.0 * tSnow);
      lCol = mix(lCol, vec3(238.0, 242.0, 246.0), smoothT);
    }
  } else if (u_isDensityMode < 0.5 && u_isPopulationMode < 0.5) {
    float highlandLift = clamp((smoothLandE - u_seaLevel - 0.14) * 26.0, -6.0, 14.0);
    if (u_themeMode == 1) {
      lCol += vec3(highlandLift * 0.65, highlandLift * 0.52, highlandLift * 0.30);
    } else if (u_themeMode == 2) {
      lCol += vec3(highlandLift * 0.85, highlandLift * 0.62, highlandLift * 0.22);
    } else if (u_themeMode == 3) {
      float posLift = max(0.0, highlandLift);
      lCol -= vec3(posLift * 0.45, posLift * 0.45, posLift * 0.42);
    } else if (u_themeMode == 4) {
      lCol += vec3(highlandLift * 0.55, highlandLift * 0.48, highlandLift * 0.34);
    }
  }

  if (u_isDensityMode < 0.5) {
    if (u_themeMode == 1 || u_themeMode == 2 || u_themeMode == 4) {
      float mottle1 = sin(wx * 0.014 + wy * 0.011) * cos(wx * 0.008 - wy * 0.018);
      float mottle2 = sin(wx * 0.036 - wy * 0.029 + 1.2) * 0.5;
      float mottleAmt = u_themeMode == 2
        ? (mottle1 * 12.0 + mottle2 * 6.0)
        : u_themeMode == 1
        ? (mottle1 * 8.0 + mottle2 * 4.0)
        : (mottle1 * 5.0 + mottle2 * 3.0);
      lCol += vec3(mottleAmt * 1.05, mottleAmt * 0.82, mottleAmt * 0.46);
    }

    uint h = (uint(px) * 374761393u + uint(py) * 668265263u) * 1274126177u;
    float grain = (float((h ^ (h >> 13u)) & 255u) / 255.0 - 0.5) * u_grainScale;
    lCol += vec3(grain, grain * 0.96, grain * 0.88);
  }

  outLand = vec4(floor(clamp(lCol, 0.0, 255.0) + 0.5) / 255.0, 1.0);

  // Pack smoothLandE in [0, 1] into 16 bits across R (hi byte) and G (lo byte).
  float q = clamp(floor(clamp(smoothLandE, 0.0, 1.0) * 65535.0 + 0.5), 0.0, 65535.0);
  float hi = floor(q / 256.0);
  float lo = q - hi * 256.0;
  outElev = vec4(hi / 255.0, lo / 255.0, 1.0, 1.0);
}
`;

const HILLSHADE_FRAG_SRC = `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D u_landBaseTex;
uniform sampler2D u_landElevTex;
uniform int u_rw;
uniform int u_rh;
uniform float u_seaLevel;
uniform float u_doHillshade;
uniform float u_hillStrength;
uniform float u_drawSlopeHatch;
uniform float u_hatchPenalty;

out vec4 outColor;

float decodeElev(vec4 packed) {
  if (packed.b < 0.5) return 0.0;
  float hi = floor(packed.r * 255.0 + 0.5);
  float lo = floor(packed.g * 255.0 + 0.5);
  return (hi * 256.0 + lo) / 65535.0;
}

void main() {
  int ix = int(floor(gl_FragCoord.x));
  int iy = int(floor(gl_FragCoord.y));
  int px = ix;
  int py = (u_rh - 1) - iy;

  vec3 base = floor(texelFetch(u_landBaseTex, ivec2(ix, iy), 0).rgb * 255.0 + 0.5);

  if (u_doHillshade > 0.5 && px >= 1 && px < u_rw - 1 && py >= 1 && py < u_rh - 1) {
    float eCenter = decodeElev(texelFetch(u_landElevTex, ivec2(ix, iy), 0));
    if (eCenter >= u_seaLevel) {
      float eRight = decodeElev(texelFetch(u_landElevTex, ivec2(ix + 1, iy), 0));
      float eLeft  = decodeElev(texelFetch(u_landElevTex, ivec2(ix - 1, iy), 0));
      float eDown  = decodeElev(texelFetch(u_landElevTex, ivec2(ix, iy - 1), 0));
      float eUp    = decodeElev(texelFetch(u_landElevTex, ivec2(ix, iy + 1), 0));

      float dx = eRight - eLeft;
      float dy = eDown - eUp;
      float shade = clamp((-dx * 0.72 - dy * 0.72) * 38.0, -1.0, 1.0);
      float reliefBoost = 0.45 + max(0.0, eCenter - u_seaLevel) * 1.25;
      float delta = shade * u_hillStrength * reliefBoost;

      if (u_drawSlopeHatch > 0.5 && shade < -0.16) {
        bool hatch1 = ((px + py) % 3) == 0;
        bool hatch2 = shade < -0.42 && ((px - py + 1200) % 4) == 0;
        if (hatch1 || hatch2) {
          delta -= u_hatchPenalty;
        }
      }

      float rDelta = delta >= 0.0 ? delta * 1.05 : delta;
      float gDelta = delta >= 0.0 ? delta * 0.96 : delta * 1.04;
      float bDelta = delta >= 0.0 ? delta * 0.82 : delta * 1.10;
      base = clamp(floor(base + vec3(rDelta, gDelta, bDelta) + 0.5), 0.0, 255.0);
    }
  }

  outColor = vec4(base / 255.0, 1.0);
}
`;

interface GLTerrainState {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  isSoftwareRenderer: boolean;
  vao: WebGLVertexArrayObject;
  unifiedProg: WebGLProgram;
  hillshadeProg: WebGLProgram;
  unifiedUniforms: Record<string, WebGLUniformLocation | null>;
  hillshadeUniforms: Record<string, WebGLUniformLocation | null>;
  regionPosElevTex: WebGLTexture;
  regionRgbTex: WebGLTexture;
  bucketMetaTex: WebGLTexture;
  bucketIndicesTex: WebGLTexture;
  fbo: WebGLFramebuffer;
  oceanTex: WebGLTexture;
  landBaseTex: WebGLTexture;
  landElevTex: WebGLTexture;
  fboWidth: number;
  fboHeight: number;
  regionTexW: number;
  indexTexW: number;
  lastGeometryKey: string;
  lastColorKey: string;
  contextLost: boolean;
}

let glState: GLTerrainState | null = null;
let glUnavailable = false;

function detectSoftwareRenderer(gl: WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(
      ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || ''
    ).toLowerCase();
    return (
      renderer.includes('swiftshader') ||
      renderer.includes('llvmpipe') ||
      renderer.includes('software') ||
      renderer.includes('basic render')
    );
  } catch {
    return false;
  }
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function linkProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

function createNearestTexture(gl: WebGL2RenderingContext): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function collectUniforms(
  gl: WebGL2RenderingContext,
  prog: WebGLProgram,
  names: string[]
): Record<string, WebGLUniformLocation | null> {
  const out: Record<string, WebGLUniformLocation | null> = {};
  for (const name of names) {
    out[name] = gl.getUniformLocation(prog, name) ?? gl.getUniformLocation(prog, name.replace('[0]', ''));
  }
  return out;
}

function getGLTerrainState(rw: number, rh: number, allowSoftware: boolean): GLTerrainState | null {
  if (glUnavailable || typeof document === 'undefined') return null;

  if (glState && glState.contextLost) {
    glState = null;
  }

  if (!glState) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = rw;
      canvas.height = rh;
      const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
      });
      if (!gl) {
        glUnavailable = true;
        return null;
      }

      const isSoftwareRenderer = detectSoftwareRenderer(gl);

      const unifiedProg = linkProgram(gl, VERT_SRC, UNIFIED_TERRAIN_FRAG_SRC);
      const hillshadeProg = linkProgram(gl, VERT_SRC, HILLSHADE_FRAG_SRC);
      const vao = gl.createVertexArray();
      const regionPosElevTex = createNearestTexture(gl);
      const regionRgbTex = createNearestTexture(gl);
      const bucketMetaTex = createNearestTexture(gl);
      const bucketIndicesTex = createNearestTexture(gl);
      const oceanTex = createNearestTexture(gl);
      const landBaseTex = createNearestTexture(gl);
      const landElevTex = createNearestTexture(gl);
      const fbo = gl.createFramebuffer();

      if (
        !unifiedProg ||
        !hillshadeProg ||
        !vao ||
        !regionPosElevTex ||
        !regionRgbTex ||
        !bucketMetaTex ||
        !bucketIndicesTex ||
        !oceanTex ||
        !landBaseTex ||
        !landElevTex ||
        !fbo
      ) {
        glUnavailable = true;
        return null;
      }

      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

      const state: GLTerrainState = {
        canvas,
        gl,
        isSoftwareRenderer,
        vao,
        unifiedProg,
        hillshadeProg,
        unifiedUniforms: collectUniforms(gl, unifiedProg, [
          'u_regionPosElev',
          'u_regionRgb',
          'u_bucketMeta',
          'u_bucketIndices',
          'u_regionTexW',
          'u_indexTexW',
          'u_cols',
          'u_rows',
          'u_cellW',
          'u_cellH',
          'u_scaleX',
          'u_scaleY',
          'u_rh',
          'u_height',
          'u_kernelR2',
          'u_seaLevel',
          'u_stopCount',
          'u_stopPos[0]',
          'u_stopCol[0]',
          'u_hatchOcean',
          'u_packIceActive',
          'u_snowline',
          'u_isDensityMode',
          'u_isPopulationMode',
          'u_useUniformThematicBase',
          'u_themeMode',
          'u_grainScale',
        ]),
        hillshadeUniforms: collectUniforms(gl, hillshadeProg, [
          'u_landBaseTex',
          'u_landElevTex',
          'u_rw',
          'u_rh',
          'u_seaLevel',
          'u_doHillshade',
          'u_hillStrength',
          'u_drawSlopeHatch',
          'u_hatchPenalty',
        ]),
        regionPosElevTex,
        regionRgbTex,
        bucketMetaTex,
        bucketIndicesTex,
        fbo,
        oceanTex,
        landBaseTex,
        landElevTex,
        fboWidth: 0,
        fboHeight: 0,
        regionTexW: 128,
        indexTexW: 128,
        lastGeometryKey: '',
        lastColorKey: '',
        contextLost: false,
      };

      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        state.contextLost = true;
      });

      glState = state;
    } catch {
      glUnavailable = true;
      return null;
    }
  }

  const s = glState;
  if (s.isSoftwareRenderer && !allowSoftware) {
    return null;
  }

  const { gl } = s;
  if (s.canvas.width !== rw || s.canvas.height !== rh) {
    s.canvas.width = rw;
    s.canvas.height = rh;
  }

  if (s.fboWidth !== rw || s.fboHeight !== rh) {
    gl.bindTexture(gl.TEXTURE_2D, s.oceanTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, rw, rh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindTexture(gl.TEXTURE_2D, s.landBaseTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, rw, rh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindTexture(gl.TEXTURE_2D, s.landElevTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, rw, rh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, s.oceanTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, s.landBaseTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, s.landElevTex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      glUnavailable = true;
      return null;
    }
    s.fboWidth = rw;
    s.fboHeight = rh;
  }

  return s;
}

function getThemeMode(themeId: CartographyStyle): number {
  switch (themeId) {
    case 'parchment':
      return 1;
    case 'vintage':
      return 2;
    case 'ink':
      return 3;
    case 'hand_drawn':
      return 4;
    default:
      return 0;
  }
}

export function isWebGL2TerrainEnabled(): boolean {
  if (glUnavailable || typeof document === 'undefined') return false;
  if (document.documentElement?.dataset?.perf === 'legacy') return false;
  return true;
}

export function renderSmoothTerrainWebGL2(
  params: SmoothTerrainWebGLParams
): { ocean: HTMLCanvasElement; land: HTMLCanvasElement } | null {
  if (!isWebGL2TerrainEnabled()) return null;

  const {
    mesh,
    sim,
    grid,
    regionRgb,
    width,
    height,
    rw,
    rh,
    seaLevel,
    snowline,
    packIceActive,
    oceanStops,
    hatchOcean,
    themeId,
    isDensityMode,
    isPopulationMode,
    useUniformThematicBase,
    geometryKey,
    colorKey,
    allowSoftware = false,
  } = params;

  const s = getGLTerrainState(rw, rh, allowSoftware);
  if (!s) return null;
  const { gl } = s;

  try {
    const { numRegions, r_x, r_y } = mesh;
    const { elevation, isRiver, waterFlux } = sim;
    const texW = s.regionTexW;
    const texH = Math.max(1, Math.ceil(numRegions / texW));
    // Bucket land flags depend on seaLevel too, so include seaLevel in the geometry upload key.
    const uploadGeomKey = `${geometryKey}|sl${seaLevel.toFixed(3)}`;

    if (s.lastGeometryKey !== uploadGeomKey) {
      const posElevData = new Float32Array(texW * texH * 4);
      for (let r = 0; r < numRegions; r++) {
        const off = r * 4;
        posElevData[off] = r_x[r];
        posElevData[off + 1] = r_y[r];
        posElevData[off + 2] = elevation[r];
        posElevData[off + 3] = isRiver[r]
          ? Math.min(0.048, 0.014 + Math.log10(Math.max(2, waterFlux[r])) * 0.015)
          : 0;
      }
      gl.bindTexture(gl.TEXTURE_2D, s.regionPosElevTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, texW, texH, 0, gl.RGBA, gl.FLOAT, posElevData);

      const { cols, rows, buckets } = grid;
      const metaData = new Float32Array(cols * rows * 4);
      let totalIndices = 0;
      for (let b = 0; b < buckets.length; b++) totalIndices += buckets[b].length;
      const idxTexW = s.indexTexW;
      const idxTexH = Math.max(1, Math.ceil(totalIndices / idxTexW));
      const idxData = new Float32Array(idxTexW * idxTexH * 4);
      let cursor = 0;
      for (let b = 0; b < buckets.length; b++) {
        const list = buckets[b];
        let hasLand = 0;
        metaData[b * 4] = cursor;
        metaData[b * 4 + 1] = list.length;
        for (let i = 0; i < list.length; i++) {
          const r = list[i];
          if (elevation[r] >= seaLevel) hasLand = 1;
          idxData[cursor * 4] = r;
          cursor++;
        }
        metaData[b * 4 + 2] = hasLand;
      }
      gl.bindTexture(gl.TEXTURE_2D, s.bucketMetaTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, cols, rows, 0, gl.RGBA, gl.FLOAT, metaData);
      gl.bindTexture(gl.TEXTURE_2D, s.bucketIndicesTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, idxTexW, idxTexH, 0, gl.RGBA, gl.FLOAT, idxData);

      s.lastGeometryKey = uploadGeomKey;
    }

    if (s.lastColorKey !== colorKey) {
      const rgbData = new Float32Array(texW * texH * 4);
      for (let r = 0; r < numRegions; r++) {
        const off3 = r * 3;
        const off4 = r * 4;
        rgbData[off4] = regionRgb[off3];
        rgbData[off4 + 1] = regionRgb[off3 + 1];
        rgbData[off4 + 2] = regionRgb[off3 + 2];
        rgbData[off4 + 3] = 1;
      }
      gl.bindTexture(gl.TEXTURE_2D, s.regionRgbTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, texW, texH, 0, gl.RGBA, gl.FLOAT, rgbData);
      s.lastColorKey = colorKey;
    }

    const scaleX = width / rw;
    const scaleY = height / rh;
    const kernelRadius = Math.min(grid.cellW, grid.cellH) * 0.99;
    const kernelR2 = kernelRadius * kernelRadius;

    gl.bindVertexArray(s.vao);
    gl.viewport(0, 0, rw, rh);

    // Pass 1: Unified MRT pass (ocean + land base + 16-bit packed land elevation)
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.fbo);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
    gl.useProgram(s.unifiedProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, s.regionPosElevTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, s.bucketMetaTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, s.bucketIndicesTex);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, s.regionRgbTex);

    const u = s.unifiedUniforms;
    gl.uniform1i(u.u_regionPosElev, 0);
    gl.uniform1i(u.u_bucketMeta, 1);
    gl.uniform1i(u.u_bucketIndices, 2);
    gl.uniform1i(u.u_regionRgb, 3);
    gl.uniform1i(u.u_regionTexW, texW);
    gl.uniform1i(u.u_indexTexW, s.indexTexW);
    gl.uniform1i(u.u_cols, grid.cols);
    gl.uniform1i(u.u_rows, grid.rows);
    gl.uniform1f(u.u_cellW, grid.cellW);
    gl.uniform1f(u.u_cellH, grid.cellH);
    gl.uniform1f(u.u_scaleX, scaleX);
    gl.uniform1f(u.u_scaleY, scaleY);
    gl.uniform1f(u.u_rh, rh);
    gl.uniform1f(u.u_height, height);
    gl.uniform1f(u.u_kernelR2, kernelR2);
    gl.uniform1f(u.u_seaLevel, seaLevel);

    const stopCount = Math.min(6, Math.max(1, oceanStops.length));
    const stopPos = new Float32Array(6);
    const stopCol = new Float32Array(18);
    for (let i = 0; i < stopCount; i++) {
      stopPos[i] = oceanStops[i][0];
      stopCol[i * 3] = oceanStops[i][1][0];
      stopCol[i * 3 + 1] = oceanStops[i][1][1];
      stopCol[i * 3 + 2] = oceanStops[i][1][2];
    }
    gl.uniform1i(u.u_stopCount, stopCount);
    gl.uniform1fv(u['u_stopPos[0]'], stopPos);
    gl.uniform3fv(u['u_stopCol[0]'], stopCol);
    gl.uniform1f(u.u_hatchOcean, hatchOcean ? 1.0 : 0.0);
    gl.uniform1f(u.u_packIceActive, packIceActive ? 1.0 : 0.0);

    gl.uniform1f(u.u_snowline, snowline);
    gl.uniform1f(u.u_isDensityMode, isDensityMode ? 1.0 : 0.0);
    gl.uniform1f(u.u_isPopulationMode, isPopulationMode ? 1.0 : 0.0);
    gl.uniform1f(u.u_useUniformThematicBase, useUniformThematicBase ? 1.0 : 0.0);
    gl.uniform1i(u.u_themeMode, getThemeMode(themeId));
    const grainScale =
      themeId === 'vintage'
        ? 12.5
        : themeId === 'parchment'
        ? 10.5
        : themeId === 'hand_drawn'
        ? 11.5
        : themeId === 'ink'
        ? 8.5
        : useUniformThematicBase
        ? 4.0
        : 6.5;
    gl.uniform1f(u.u_grainScale, grainScale);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Blit ocean attachment to default framebuffer and snapshot it into oceanCanvas
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, s.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, rw, rh, 0, 0, rw, rh, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    const oceanCanvas = document.createElement('canvas');
    oceanCanvas.width = rw;
    oceanCanvas.height = rh;
    const oceanCtx = oceanCanvas.getContext('2d');
    if (!oceanCtx) return null;
    oceanCtx.drawImage(s.canvas, 0, 0);

    // Pass 2: Topographic hillshade & optional engraved slope hatching
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(s.hillshadeProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, s.landBaseTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, s.landElevTex);
    const h = s.hillshadeUniforms;
    gl.uniform1i(h.u_landBaseTex, 0);
    gl.uniform1i(h.u_landElevTex, 1);
    gl.uniform1i(h.u_rw, rw);
    gl.uniform1i(h.u_rh, rh);
    gl.uniform1f(h.u_seaLevel, seaLevel);
    const doHillshade = !isDensityMode && !isPopulationMode;
    const hillStrength = useUniformThematicBase
      ? themeId === 'ink'
        ? 19
        : themeId === 'vintage' || themeId === 'hand_drawn'
        ? 16
        : themeId === 'parchment'
        ? 13
        : 9.5
      : themeId === 'ink'
      ? 24
      : 20;
    const drawSlopeHatch = themeId === 'ink' || themeId === 'hand_drawn';
    gl.uniform1f(h.u_doHillshade, doHillshade ? 1.0 : 0.0);
    gl.uniform1f(h.u_hillStrength, hillStrength);
    gl.uniform1f(h.u_drawSlopeHatch, drawSlopeHatch ? 1.0 : 0.0);
    gl.uniform1f(h.u_hatchPenalty, themeId === 'ink' ? 26.0 : 18.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const landCanvas = document.createElement('canvas');
    landCanvas.width = rw;
    landCanvas.height = rh;
    const landCtx = landCanvas.getContext('2d');
    if (!landCtx) return null;
    landCtx.drawImage(s.canvas, 0, 0);

    gl.bindVertexArray(null);

    if (gl.isContextLost()) {
      s.contextLost = true;
      return null;
    }

    return { ocean: oceanCanvas, land: landCanvas };
  } catch {
    return null;
  }
}
