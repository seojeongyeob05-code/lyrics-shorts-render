# 18강 2회차(강의자료 재대조) 검산: 방법 1 직접 대입, 방법 2 매개변수 공식 계산 / sympy dsolve
import sympy as sp
x = sp.symbols('x', positive=True); B = sp.symbols('B')
L3 = lambda Y: Y.diff(x, 3) - 3*Y.diff(x, 2) + 3*Y.diff(x) - Y
# 예제 4: y''' - 3y'' + 3y' - y = e^x / x^2  ->  y_p = -x ln x e^x
r = sp.exp(x)/x**2
yp = -x*sp.log(x)*sp.exp(x)
assert sp.simplify(L3(yp) - r) == 0
for W in [x*sp.log(x)*sp.exp(x), -sp.log(x)*sp.exp(x), -sp.exp(x)/x]:
    assert sp.simplify(L3(W) - r) != 0
ys = [sp.exp(x), x*sp.exp(x), x**2*sp.exp(x)]
M = sp.Matrix([[f.diff(x, i) for f in ys] for i in range(3)]); Wr = sp.simplify(M.det())
assert sp.simplify(Wr - 2*sp.exp(3*x)) == 0
yp2 = 0
for k in range(3):
    Mk = M.copy(); Mk[:, k] = sp.Matrix([0, 0, 1])
    yp2 += ys[k]*sp.integrate(sp.simplify(Mk.det()*r/Wr), x)
print('매개변수 공식 y_p =', sp.simplify(yp2))
assert sp.simplify(yp2 - yp) == 0
# 381: y'''' + 3y'' - 4y = 6 sin x  ->  y_p = B sin x, B = -1
L4 = lambda Y: Y.diff(x, 4) + 3*Y.diff(x, 2) - 4*Y
assert sp.solve(sp.simplify(L4(B*sp.sin(x)) - 6*sp.sin(x)), B) == [-1]
assert sp.factor(sp.Symbol('l')**4 + 3*sp.Symbol('l')**2 - 4) == (sp.Symbol('l') - 1)*(sp.Symbol('l') + 1)*(sp.Symbol('l')**2 + 4)
t = sp.symbols('t'); y = sp.Function('y')
print('381 dsolve:', sp.dsolve(y(t).diff(t, 4) + 3*y(t).diff(t, 2) - 4*y(t) - 6*sp.sin(t)).rhs)
print('verify18c OK')
