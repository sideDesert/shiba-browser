#version 300 es
precision highp float;
in vec3 radiance;
out vec4 color;

void main() {
  vec2 d=gl_PointCoord-.5;
  color=vec4(radiance*exp(-dot(d,d)*26.),0.);
}
