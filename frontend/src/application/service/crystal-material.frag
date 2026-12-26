#version 300 es
precision highp float;
uniform sampler2D mineral, lattice, creature, shell;
uniform vec3 joints[4];
uniform highp sampler3D suspension;
uniform int fieldDepth;
uniform float power;
uniform bool moving;
uniform float time;
uniform vec2 resolution, hit;
uniform vec3 amber, ivory, plum;
out vec4 color;

// The visible face sits inside the 130 x 183 quartz image in the assembly.
vec2 uv(vec2 p) { return (vec2(4.8,17.36) + p*vec2(120.,119.9))/vec2(130.,183.); }

float segment(vec2 p, vec2 a, vec2 b) {
  vec2 ab=b-a;
  return length(p-a-ab*clamp(dot(p-a,ab)/max(dot(ab,ab),1e-7),0.,1.));
}

float density(vec3 q, float phase) {
  // Vary the inclusion field with depth, keeping it fixed in the mineral as the beam moves.
  vec2 s=q.xy*vec2(.8,.67)+q.z*vec2(.37,-.23);
  vec3 grain=textureLod(mineral,s,1.).rgb;
  float fault=q.y+.43*q.x-.56*q.z+.12*grain.g;
  float vein=abs(fract(fault*4.7)-.5);
  float glint=pow(.5+.5*cos(phase+fault*18.+grain.g*5.),3.);
  return .035+grain.g*grain.g+(.4+4.*glint)*exp(-vein*52.);
}

void main() {
  vec2 p=gl_FragCoord.xy/resolution;
  p.y=1.-p.y;
  vec4 base=texture(shell,uv(p));
  // Project the four moving joints into the front face. Keep the mineral
  // texture stationary and transport only the optical difference of the animal.
  vec2 eye=vec2(.41,.68)+joints[0].xy;
  vec2 chest=vec2(.54,.74)+joints[1].xy;
  vec2 tail=vec2(.48,.89)+joints[2].xy;
  vec2 gills=vec2(.61,.49)+joints[3].xy;
  vec4 dist=vec4(length(p-eye),length(p-chest),length(p-tail),length(p-gills));
  vec4 weight=exp(-dist*dist*74.);
  weight/=max(dot(weight,vec4(1.)),.0001);
  vec3 offset=joints[0]*weight.x+joints[1]*weight.y+joints[2]*weight.z+joints[3]*weight.w;
  vec2 local=p-offset.xy+(p-chest)*offset.z*.65;
  local=mix(p-joints[0].xy,local,smoothstep(.025,.105,dist.x));
  vec2 animal=(local*vec2(670.5,669.9)+vec2(116.22,24.36)-vec2(284.,284.5))/vec2(340.,390.);
  float body=1.-smoothstep(.76,1.1,length(2.*animal-1.));
  vec3 skin=texture(mineral,uv(local)).rgb;
  if(moving) skin=mix(skin,texture(creature,animal).rgb,1.-smoothstep(.78,1.,length(2.*animal-1.)));
  // Relative transmission preserves the glass, without subtracting bright
  // flecks from dark skin when the head moves across a mineral inclusion.
  vec3 transmissionRatio=(skin+.07)/(texture(shell,uv(local)).rgb+.07);
  vec3 embedded=mix(base.rgb*transmissionRatio,skin,smoothstep(.45,.97,body));
  vec3 stone=mix(base.rgb,embedded,body);
  vec2 bevel, seam, bend;
  if(power>0.) {
    bevel=hit-clamp(hit,vec2(.17,.36),vec2(.87,1.));
    seam=hit-bevel;
    if(bevel.y<0. && bevel.x==0.) seam.x+=.5*(eye.x-hit.x)*-bevel.y/.36;
    if(bevel.x!=0. && bevel.y==0.) seam.y+=(eye.y-hit.y)*abs(bevel.x)/.55;
    bend=mix(eye,seam,.54)+vec2(.026,-.034)*min(1.,length(seam-eye)/.42);
  }

  // Back-project the viewing ray through the cut faces into the stone.
  vec2 slope=vec2(p.x<.17 ? -.74 : p.x>.87 ? .66 : 0.,0.);
  if(p.y<.36) slope=vec2(p.x<.64 ? -.28 : .48,-.75);
  vec3 view=refract(vec3(0,0,-1),normalize(vec3(slope,1.)),1./1.54);
  float scatter=0., violet=0.;
  float phase=time*1.4;
  float grains=0., charged=0., clouds=0.;
  float imprint=texture(lattice,p).r;
  vec2 drift=vec2(0.);
  for(int i=0;i<fieldDepth;i++) {
    float z=(float(i)+.5)/float(fieldDepth);
    vec3 q=vec3(p+view.xy*z*.38,z);
    vec3 samplePoint=vec3(q.xy+(.5-stone.rg)*.018,q.z);
    vec2 field=textureLod(suspension,samplePoint,0.).rg;
    float plane=density(q,phase);
    float visibility=exp(-z*1.25)*(1.-body*smoothstep(.25,.65,z));
    // Broad plumes follow the same particles as the fine grains. Charged
    // material transmits more gold and displaces the cooler violet suspension.
    vec2 mist=textureLod(suspension,samplePoint,1.85).rg;
    violet+=smoothstep(.058,.17,mist.r-.7*mist.g)*visibility*(.16+plane);
    grains+=pow(field.r,3.)*visibility;
    charged+=field.g*visibility*(.5+plane);
    clouds+=field.r*plane*visibility;
    drift+=field.r*vec2(cos(z*6.28),sin(z*6.28))*visibility;
    if(power>0.) {
      vec2 source=z<.18 ? mix(hit,seam,z/.18) :
                  z<.55 ? mix(seam,bend,(z-.18)/.37) : mix(bend,eye,(z-.55)/.45);
      vec2 d=q.xy-source;
      scatter+=plane*(1.+field.r*2.)*exp(-2.*z)/(1.+dot(d,d)*38.);
    }
  }

  // Sharp changes in transmission come from the actual inclusions and polished edges.
  vec3 coarse=textureLod(mineral,uv(p),4.).rgb;
  float ridge=length(base.rgb-coarse);
  // Moving layers bend the soft interior. Keep the outer facets and eye registered.
  float interior=(1.-body)*(1.-smoothstep(.04,.23,ridge))*(1.-smoothstep(.0,.35,length(slope)));
  vec3 refracted=texture(shell,uv(p+drift*.014)).rgb;
  stone=mix(stone,refracted,interior*.58);
  float transmission=smoothstep(.1,.54,stone.g);
  float glint=.5+.5*sin(phase+stone.g*9.+dot(p,vec2(8.,-12.)));
  vec3 gold=amber*amber*amber;
  vec3 light=vec3(0.);
  if(power>0.) {
    float path=min(segment(p,eye,bend),min(segment(p,bend,seam),segment(p,seam,hit)));
    float aa=1./resolution.x;
    float core=1.-smoothstep(.0006,.0022+aa*.65,path);
    vec2 delta=p-hit;
    vec2 axis=abs(bevel.x)>.0 ? vec2(.08,.997) : normalize(vec2(1.,bevel.y<0. ? -.47 : -.23));
    float caustic=length(vec2(dot(delta,axis)*.19,dot(delta,vec2(-axis.y,axis.x))));
    float focus=exp(-caustic*116.)+exp(-length(delta)*37.);
    float flux=scatter*.25+focus*.45;
    light=gold*flux*(.035+transmission)*(.16+ridge*(5.+glint*11.)+stone.r*stone.r);
    light+=amber*(core*.84+exp(-path*67.)*.33+focus*.72);
    light+=ivory*(core*.47+pow(focus*.5,4.)+exp(-length(p-eye)*138.));
    light*=power;
  }
  float fissures=pow(smoothstep(.012,.185,ridge),1.6);
  light+=gold*imprint*(.12+1.8*fissures+transmission*.3)*(.85+.3*glint);
  light+=gold*charged*.43+mix(plum,gold,.35)*grains*.13;
  light+=plum*clouds*.055;
  float pigment=1.-exp(-violet*.46);
  stone*=exp(-.13*clouds-pigment*vec3(.36,.45,.04));
  light+=pow(plum,vec3(5.,9.,1.))*pigment*(.09+.34*stone.b+.14*ridge);
  vec3 lit=1.-(1.-stone)*exp(-light);
  color=vec4(lit*base.a,base.a);
}
