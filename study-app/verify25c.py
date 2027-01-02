# 25강 2회차(강의자료 재대조) 검산: 방법 1 구간별 직접 대입 + 충격 순간 y 이어짐·y' 점프, 방법 2 sympy 라플라스 과정 그대로 + 역변환 비교
import sympy as sp
t, s = sp.symbols('t s', positive=True); pi = sp.pi
def num(e, tv): return complex(sp.N(e.subs(t, tv))).real
# 예제 1: y'' + y = 4 delta(t - 2pi), y(0)=1, y'(0)=0  ->  cos t + 4 sin t u(t - 2pi)
Y1 = s/(s**2 + 1) + 4*sp.exp(-2*pi*s)/(s**2 + 1)
y1 = sp.inverse_laplace_transform(Y1, s, t)
A, B = sp.cos(t), sp.cos(t) + 4*sp.sin(t)
for tv in [1.0, 5.0, 7.0, 9.0]:
    assert abs(num(y1, tv) - float((A if tv < 2*float(pi) else B).subs(t, tv))) < 1e-9
assert sp.simplify(B.diff(t, 2) + B) == 0 and sp.simplify((B - A).subs(t, 2*pi)) == 0 and sp.simplify((B - A).diff(t).subs(t, 2*pi) - 4) == 0  # y' 가 4 점프
# 예제 2: y'' + 2y' + 5y = 25t - 100 delta(t - pi), y(0)=-2, y'(0)=5  ->  -2 + 5t - 50 e^{-(t-pi)} sin 2(t-pi) u(t-pi)
E = sp.Symbol('E'); Yv = sp.Symbol('Y')
YE = sp.solve(s**2*Yv + 2*s - 5 + 2*(s*Yv + 2) + 5*Yv - 25/s**2 + 100*E, Yv)[0]
Ys = YE.subs(E, sp.exp(-pi*s))
G0 = sp.apart(sp.simplify(YE.subs(E, 0)), s); print('예제2 앞부분:', G0)
assert sp.simplify(G0 - (-2/s + 5/s**2)) == 0
y2 = sp.inverse_laplace_transform(Ys, s, t)
P, Q = -2 + 5*t, -2 + 5*t - 50*sp.exp(-(t - pi))*sp.sin(2*t)
for tv in [1.0, 2.5, 3.5, 5.0]:
    assert abs(num(y2, tv) - float((P if tv < float(pi) else Q).subs(t, tv))) < 1e-7
L = lambda f: f.diff(t, 2) + 2*f.diff(t) + 5*f
assert sp.simplify(L(P) - 25*t) == 0 and sp.simplify(L(Q) - 25*t) == 0
assert P.subs(t, 0) == -2 and P.diff(t).subs(t, 0) == 5
assert sp.simplify((Q - P).subs(t, pi)) == 0 and sp.simplify((Q - P).diff(t).subs(t, pi) + 100) == 0   # y' 가 -100 점프
print('verify25c OK')
