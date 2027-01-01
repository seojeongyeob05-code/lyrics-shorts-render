# 24강 2회차(강의자료 재대조) 검산: 방법 1 구간별 직접 대입 + 이어짐, 방법 2 sympy laplace / inverse_laplace
import sympy as sp
t, s = sp.symbols('t s', positive=True); H = sp.Heaviside; pi = sp.pi
# 예제 1: y'' + 4y = 4cos t (0<t<pi), 0 (pi<t), y(0)=4, y'(0)=0
r = 4*sp.cos(t)*(1 - H(t - pi))
R = sp.laplace_transform(r, t, s, noconds=True)
assert sp.simplify(R - 4*s*(1 + sp.exp(-pi*s))/(s**2 + 1)) == 0          # 입력 변환 (부호 반전으로 +)
for W in [4*s*(1 - sp.exp(-pi*s))/(s**2 + 1), 4*(1 + sp.exp(-pi*s))/(s**2 + 1)]:
    assert sp.simplify(R - W) != 0
y1 = sp.Rational(8, 3)*sp.cos(2*t) + sp.Rational(4, 3)*sp.cos(t)          # t < pi
y2 = sp.Rational(4, 3)*sp.cos(2*t)                                        # t > pi
assert sp.simplify(y1.diff(t, 2) + 4*y1 - 4*sp.cos(t)) == 0 and sp.simplify(y2.diff(t, 2) + 4*y2) == 0
assert y1.subs(t, 0) == 4 and y1.diff(t).subs(t, 0) == 0
assert sp.simplify(y1.subs(t, pi) - y2.subs(t, pi)) == 0 and sp.simplify(y1.diff(t).subs(t, pi) - y2.diff(t).subs(t, pi)) == 0
Y = (4*s + R)/(s**2 + 4)
yi = sum(sp.inverse_laplace_transform(term, s, t) for term in sp.expand(sp.apart(sp.expand(Y).subs(sp.exp(-pi*s), sp.Symbol('E')), s)).subs(sp.Symbol('E'), sp.exp(-pi*s)).as_ordered_terms())
for tv in [0.5, 2.0, 3.5, 6.0]:
    ref = y1 if tv < float(pi) else y2
    assert abs(complex(sp.N(yi.subs(t, tv))).real - float(ref.subs(t, tv))) < 1e-9
# 502: y'' + y = u(t - 3pi), y(0)=2, y'(0)=0  ->  2cos t + (1 + cos t) u(t - 3pi)
ans = 2*sp.cos(t) + (1 + sp.cos(t))*H(t - 3*pi)
Y5 = 2*s/(s**2 + 1) + sp.exp(-3*pi*s)/(s*(s**2 + 1))
yi5 = sp.inverse_laplace_transform(Y5, s, t)
for tv in [1.0, 5.0, 9.0, 10.5, 13.0]:
    assert abs(complex(sp.N(yi5.subs(t, tv))).real - float(ans.subs(t, tv))) < 1e-9
a, b = 2*sp.cos(t), 1 + 3*sp.cos(t)
assert sp.simplify(b.diff(t, 2) + b - 1) == 0 and sp.simplify(a.subs(t, 3*pi) - b.subs(t, 3*pi)) == 0
bad = 2*sp.cos(t) + (1 - sp.cos(t))*H(t - 3*pi)
assert abs(float(bad.subs(t, 10.5)) - float(ans.subs(t, 10.5))) > 1e-3
print('verify24c OK')
