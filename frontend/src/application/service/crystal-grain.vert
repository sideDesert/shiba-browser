#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in float charge;
uniform float size;
uniform vec3 amber;
out vec3 radiance;

void main() {
  vec2 p=position.xy;
  float z=position.z;
  float silhouette=1.-smoothstep(.09,.21,length((p-vec2(.5,.68))*vec2(1.,.76)));
  float visibility=(1.-silhouette*smoothstep(.24,.52,z))*(1.-.76*z);
  float variation=fract(float(gl_VertexID)*.618);
  float focus=1.-smoothstep(.04,.5,abs(z-.42));
  radiance=mix(vec3(1.),amber,.48+charge*.5)*visibility*(.12+.4*variation+.85*charge)*(.28+.72*focus);
  gl_PointSize=size*(.65+variation+.65*(1.-focus));
  gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);
}
