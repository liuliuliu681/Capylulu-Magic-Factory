import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { MagicFactoryConfig } from '../config/defaultConfig';

/**
 * Selective HDR Bloom + ToneMapping post-processing pipeline.
 * Uses HalfFloatType render target so cream studio surfaces (<0.90) never wash out,
 * while emissive magic elements (>0.88) bloom smoothly.
 */
export class PostProcessing {
  readonly composer: EffectComposer;
  readonly bloomPass: UnrealBloomPass;
  private renderTarget: THREE.WebGLRenderTarget;
  private bloomEnabled: boolean;
  private baseBloomStrength: number;
  private readonly antialias = new ShaderPass(FXAAShader);
  private readonly supportsMsaa: boolean;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    config: MagicFactoryConfig,
    msaaSamples: number
  ) {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);

    const gl = renderer.getContext();
    const dbgInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbgInfo ? String(gl.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGL = /swiftshader|llvmpipe|software/i.test(rendererStr);

    this.supportsMsaa = renderer.capabilities.isWebGL2 && !isSoftwareGL;
    this.renderTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples: renderer.capabilities.isWebGL2 && !isSoftwareGL ? msaaSamples : 0
    });

    this.composer = new EffectComposer(renderer, this.renderTarget);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.setSize(width, height);

    const renderPass = new RenderPass(scene, camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      config.bloom.strength,
      config.bloom.radius,
      config.bloom.threshold
    );
    this.bloomEnabled = config.bloom.enabled;
    this.baseBloomStrength = config.bloom.strength;
    this.bloomPass.enabled = this.bloomEnabled;
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);
    this.composer.addPass(this.antialias);
    this.resize(width, height, renderer.getPixelRatio(), msaaSamples);
  }

  applyConfig(config: MagicFactoryConfig): void {
    this.bloomEnabled = config.bloom.enabled;
    this.baseBloomStrength = config.bloom.strength;
    this.bloomPass.enabled = this.bloomEnabled;
    this.bloomPass.strength = config.bloom.strength;
    this.bloomPass.threshold = config.bloom.threshold;
    this.bloomPass.radius = config.bloom.radius;
  }

  setBurstBloomBoost(extraStrength: number, night = 0): void {
    this.bloomPass.strength = this.bloomEnabled ? this.baseBloomStrength + .038 * night + extraStrength * (1 - .26 * night) : 0;
  }

  resize(width: number, height: number, pixelRatio: number, msaaSamples: number): void {
    const samples = this.supportsMsaa ? msaaSamples : 0;
    for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (target.samples !== samples) {
        target.samples = samples;
        target.dispose();
      }
    }
    this.antialias.enabled = samples === 0;
    this.antialias.uniforms.resolution.value.set(1 / (width * pixelRatio), 1 / (height * pixelRatio));
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width, height);
  }

  render(): void {
    this.composer.render();
  }

  dispose(): void {
    this.bloomPass.dispose();
    this.antialias.dispose();
    this.composer.dispose();
  }
}
