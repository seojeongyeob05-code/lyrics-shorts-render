# 17강 2회차(강의자료 재대조) 검산: 방법 1 직접 대입·미분, 방법 2 sympy dsolve / 극값 일반식
import sympy as sp
t, m, c, k, C1, C2 = sp.symbols('t m c k C1 C2', positive=True)
# 과제 1: 임계감쇠 y = e^{-ct/2m}(C1 + C2 t) 의 극값 시각 t* = 2m/c - C1/C2
Y = sp.exp(-c*t/(2*m))*(C1 + C2*t)
ts = sp.solve(sp.diff(Y, t), t); print('과제1 t* =', ts)
assert len(ts) == 1 and sp.simplify(ts[0] - (2*m/c - C1/C2)) == 0
# 문제: y'' + 2y' + y = 0, y(0) = 1, y'(0) = 2  ->  y = (1 + 3t)e^{-t}, 극대 t = 2/3
y = sp.Function('y')
sol = sp.dsolve(y(t).diff(t, 2) + 2*y(t).diff(t) + y(t), ics={y(0): 1, y(t).diff(t).subs(t, 0): 2}).rhs
print('IVP:', sol); assert sp.simplify(sol - (1 + 3*t)*sp.exp(-t)) == 0
tm = sp.solve(sp.diff(sol, t), t); assert tm == [sp.Rational(2, 3)]
assert sp.diff(sol, t, 2).subs(t, sp.Rational(2, 3)) < 0                    # 극대
assert sp.Rational(2, 3) == (2*1/sp.Integer(2) - sp.Rational(1, 3))          # 공식 2m/c - C1/C2
# 부족감쇠 주기 T = 4 pi m / sqrt(4mk - c^2): c 가 커지면 T 증가, k 가 커지면 T 감소
T = 4*sp.pi*m/sp.sqrt(4*m*k - c**2)
assert sp.simplify(sp.diff(T, c) - 4*sp.pi*m*c/(4*m*k - c**2)**sp.Rational(3, 2)) == 0      # > 0
assert sp.simplify(sp.diff(T, k) + 8*sp.pi*m**2/(4*m*k - c**2)**sp.Rational(3, 2)) == 0     # < 0
print('T(c=1), T(c=2) with m=k=2:', [sp.N(T.subs({m: 2, k: 2, c: v}), 4) for v in (1, 2)])
print('verify17c OK')
