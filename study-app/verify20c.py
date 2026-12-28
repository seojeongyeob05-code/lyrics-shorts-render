# 20강 2회차(강의자료 재대조) 검산: 방법 1 정방향 변환으로 되돌려 확인, 방법 2 sympy 역변환 / 부분분수
import sympy as sp
t, s = sp.symbols('t s', positive=True)
L = lambda f: sp.simplify(sp.laplace_transform(f, t, s, noconds=True))
iL = lambda F: sp.simplify(sp.inverse_laplace_transform(F, s, t))
# 예제 3 (2): (-s + 11)/(s^2 - 2s - 3) = 2/(s - 3) - 3/(s + 1)  ->  2e^{3t} - 3e^{-t}
F = (-s + 11)/(s**2 - 2*s - 3)
print('부분분수:', sp.apart(F, s)); assert sp.simplify(sp.apart(F, s) - (2/(s - 3) - 3/(s + 1))) == 0
f = 2*sp.exp(3*t) - 3*sp.exp(-t)
assert sp.simplify(L(f) - F) == 0 and sp.simplify(iL(F) - f) == 0
for W in [2*sp.exp(-3*t) - 3*sp.exp(t), 3*sp.exp(3*t) - 2*sp.exp(-t), -sp.exp(3*t) + 11*sp.exp(-t)]:
    assert sp.simplify(L(W) - F) != 0
# 418: 1/(4s + 1) = (1/4) * 1/(s + 1/4)  ->  (1/4) e^{-t/4}
G = 1/(4*s + 1); g = sp.exp(-t/4)/4
assert sp.simplify(L(g) - G) == 0 and sp.simplify(iL(G) - g) == 0
for W in [sp.exp(-t/4), sp.exp(-4*t)/4, sp.exp(-4*t)]:
    assert sp.simplify(L(W) - G) != 0
# 기존 문제: (s + 3)/((s + 1)^2 + 4) -> e^{-t}(cos 2t + sin 2t)
assert sp.simplify(iL((s + 3)/((s + 1)**2 + 4)) - sp.exp(-t)*(sp.cos(2*t) + sp.sin(2*t))) == 0
print('verify20c OK')
