# 21강 2회차(강의자료 재대조) 검산: 방법 1 통분해서 원래 식으로 되돌리기, 방법 2 sympy apart / 역변환
import sympy as sp
s, t = sp.symbols('s t', positive=True)
# 예제 1 (3): 1/(s^3 - 1) = A/(s-1) + (Bs + C)/(s^2 + s + 1), A = 1/3, B = -1/3, C = -2/3
A, B, C = sp.Rational(1, 3), sp.Rational(-1, 3), sp.Rational(-2, 3)
pf = A/(s - 1) + (B*s + C)/(s**2 + s + 1)
assert sp.simplify(pf - 1/(s**3 - 1)) == 0
print('apart:', sp.apart(1/(s**3 - 1), s)); assert sp.simplify(sp.apart(1/(s**3 - 1), s) - pf) == 0
# 단계별: s=1 근 대입 -> A, s->inf 극한 -> 0 = A + B, s = 0 -> -1 = -A + C
assert sp.limit((s - 1)/(s**3 - 1), s, 1) == A and A + B == 0 and -A + C == -1
assert C != sp.Rational(2, 3) and C != sp.Rational(-1, 3)
# TIP: (s - 1)/(s + 1)^2 = 1/(s + 1) - 2/(s + 1)^2  ->  e^{-t} - 2t e^{-t}
F = (s - 1)/(s + 1)**2
assert sp.simplify(F - (1/(s + 1) - 2/(s + 1)**2)) == 0
f = sp.exp(-t) - 2*t*sp.exp(-t)
assert sp.simplify(sp.inverse_laplace_transform(F, s, t) - f) == 0
L = lambda g: sp.simplify(sp.laplace_transform(g, t, s, noconds=True))
assert sp.simplify(L(f) - F) == 0
for W in [sp.exp(-t) + 2*t*sp.exp(-t), sp.exp(-t) - t*sp.exp(-t), (1 - 2*t)*sp.exp(t)]:
    assert sp.simplify(L(W) - F) != 0
print('verify21c OK')
