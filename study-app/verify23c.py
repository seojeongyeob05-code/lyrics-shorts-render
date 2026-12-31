# 23강 2회차(강의자료 재대조) 검산: 방법 1 구간별 직접 대입(정의대로 적분), 방법 2 sympy laplace / inverse / dsolve
import sympy as sp
t, s = sp.symbols('t s', positive=True); H = sp.Heaviside; pi = sp.pi
# 예제 1 (3): f = sin t (pi/2 < t < pi), 0 그 외  ->  s e^{-pi s/2}/(s^2+1) + e^{-pi s}/(s^2+1)
F_def = sp.integrate(sp.exp(-s*t)*sp.sin(t), (t, pi/2, pi))           # 정의대로 적분
F_ans = s*sp.exp(-pi*s/2)/(s**2 + 1) + sp.exp(-pi*s)/(s**2 + 1)
assert sp.simplify(F_def - F_ans) == 0
F_sym = sp.laplace_transform(sp.sin(t)*(H(t - pi/2) - H(t - pi)), t, s, noconds=True)
assert sp.simplify(F_sym - F_ans) == 0
for W in [s*sp.exp(-pi*s/2)/(s**2 + 1) - sp.exp(-pi*s)/(s**2 + 1), sp.exp(-pi*s/2)/(s**2 + 1) - sp.exp(-pi*s)/(s**2 + 1),
          s*sp.exp(-pi*s/2)/(s**2 + 1) - s*sp.exp(-pi*s)/(s**2 + 1)]:
    assert sp.simplify(F_def - W) != 0
# 풀이 알고리즘 예: y'' + y = u(t - pi), y(0) = 1, y'(0) = 0  ->  y = cos t + (1 + cos t) u(t - pi)
Y = s/(s**2 + 1) + sp.exp(-pi*s)/(s*(s**2 + 1))
y_inv = sp.inverse_laplace_transform(Y, s, t)
ans = sp.cos(t) + (1 + sp.cos(t))*H(t - pi)
for tv in [0.3, 1.0, 2.5, 3.5, 5.0, 7.7]:
    assert abs(float(y_inv.subs(t, tv)) - float(ans.subs(t, tv))) < 1e-9
y1, y2 = sp.cos(t), 1 + 2*sp.cos(t)                                    # 구간별: t < pi, t > pi
assert sp.simplify(y1.diff(t, 2) + y1) == 0 and sp.simplify(y2.diff(t, 2) + y2 - 1) == 0
assert y1.subs(t, 0) == 1 and y1.diff(t).subs(t, 0) == 0
assert sp.simplify(y1.subs(t, pi) - y2.subs(t, pi)) == 0 and sp.simplify(y1.diff(t).subs(t, pi) - y2.diff(t).subs(t, pi)) == 0  # 이어짐
bad = sp.cos(t) + (1 - sp.cos(t))*H(t - pi)                            # cos(t - pi) 부호 실수
assert abs(float(bad.subs(t, 5.0)) - float(ans.subs(t, 5.0))) > 1e-3
print('verify23c OK')
