# 22강 2회차(강의자료 재대조) 검산: 방법 1 ODE·초기조건에 직접 대입, 방법 2 라플라스 과정을 sympy로 그대로 + dsolve
import sympy as sp
t, s = sp.symbols('t s', positive=True); Y = sp.symbols('Y'); y = sp.Function('y')
def check(L, y0, y1, rhs, ans):
    assert sp.simplify(L(ans) - rhs) == 0, 'ODE'
    assert sp.simplify(ans.subs(t, 0) - y0) == 0 and sp.simplify(ans.diff(t).subs(t, 0) - y1) == 0, 'IC'
# 예제 1: y'' + y' - 6y = 0, y(0) = 1, y'(0) = 1  ->  4/5 e^{2t} + 1/5 e^{-3t}
L1 = lambda f: f.diff(t, 2) + f.diff(t) - 6*f
a1 = sp.Rational(4, 5)*sp.exp(2*t) + sp.Rational(1, 5)*sp.exp(-3*t)
check(L1, 1, 1, 0, a1)
Ys = sp.solve((s**2*Y - s - 1) + (s*Y - 1) - 6*Y, Y)[0]; print('예제1 Y =', sp.factor(Ys), '=', sp.apart(Ys, s))
assert sp.simplify(sp.apart(Ys, s) - (sp.Rational(4, 5)/(s - 2) + sp.Rational(1, 5)/(s + 3))) == 0
# 448: y'' + 9y = 10 e^{-t}, y(0) = y'(0) = 0  ->  e^{-t} - cos 3t + (1/3) sin 3t
L2 = lambda f: f.diff(t, 2) + 9*f
a2 = sp.exp(-t) - sp.cos(3*t) + sp.sin(3*t)/3
check(L2, 0, 0, 10*sp.exp(-t), a2)
Y2 = sp.solve(s**2*Y + 9*Y - 10/(s + 1), Y)[0]; print('448 apart:', sp.apart(Y2, s))
assert sp.simplify(sp.inverse_laplace_transform(Y2, s, t) - a2) == 0
for W in [sp.exp(-t) + sp.cos(3*t) - sp.sin(3*t)/3, sp.exp(-t) - sp.cos(3*t) + sp.sin(3*t), sp.exp(-t) - sp.cos(3*t)]:
    ok = sp.simplify(L2(W) - 10*sp.exp(-t)) == 0 and W.subs(t, 0) == 0 and sp.simplify(W.diff(t).subs(t, 0)) == 0
    assert not ok
print('dsolve 448:', sp.dsolve(y(t).diff(t, 2) + 9*y(t) - 10*sp.exp(-t), ics={y(0): 0, y(t).diff(t).subs(t, 0): 0}).rhs)
print('verify22c OK')
