# 08강 2회차(강의자료 재대조) 검산: 방법 1 직접 대입, 방법 2 sympy (극한·dsolve·단위)
import sympy as sp
g, h, A, a, t, H, v2 = sp.symbols('g h A a t H v2', positive=True)
# 베르누이 → 토리첼리: P1 = P2, 연속 A v1 = a v2  ->  v1^2/2 + g h = v2^2/2
v1 = a/A*v2
sol = [x for x in sp.solve(sp.Eq(v1**2/2 + g*h, v2**2/2), v2) if x.subs({A: 10, a: 1, g: 1, h: 1}) > 0][0]
print('정확한 v2 =', sp.simplify(sol))
r = sp.symbols('r', positive=True)                       # r = a/A
assert sp.limit(sp.simplify(sol).subs(a, r*A), r, 0) == sp.sqrt(2*g*h)
# 단위: [A dh/dt] = m^2 * m/s, [a v] = m^2 * m/s  -> m^3/s
m, s = sp.symbols('m s', positive=True)
assert sp.simplify(m**2*(m/s) - m**3/s) == 0 and sp.simplify(m**2*sp.sqrt((m/s**2)*m) - m**3/s) == 0
# 해: 앱의 꼴과 강의 꼴이 같은지, ODE·초기조건 대입
happ = (sp.sqrt(H) - a/A*sp.sqrt(g/2)*t)**2
hlec = (a*sp.sqrt(2*g)/(2*A)*t - sp.sqrt(H))**2
assert sp.simplify(happ - hlec) == 0
assert sp.simplify(A*happ.diff(t) + a*sp.sqrt(2*g)*(sp.sqrt(H) - a/A*sp.sqrt(g/2)*t)) == 0   # sqrt(h) = 양수 구간
assert happ.subs(t, 0) == H
# T 비례: T = (A/a) sqrt(2H/g)
T = A/a*sp.sqrt(2*H/g)
assert sp.simplify(happ.subs(t, T)) == 0
assert sp.simplify(T.subs(H, 4*H)/T) == 2 and sp.simplify(T.subs(A, 2*A)/T) == 2
print('verify08c OK')
