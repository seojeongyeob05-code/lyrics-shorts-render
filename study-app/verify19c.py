# 19강 2회차(강의자료 재대조) 검산: 방법 1 직접 대입, 방법 2 매개변수 공식 sympy 계산 / 인수분해
import sympy as sp
x = sp.symbols('x', positive=True); m = sp.symbols('m')
EC = lambda a, b, c, d, Y: a*x**3*Y.diff(x, 3) + b*x**2*Y.diff(x, 2) + c*x*Y.diff(x) + d*Y
# 예제 1: x^3y''' + 5x^2y'' + 7xy' + 8y = 0  ->  (m + 2)(m^2 + 4)
aux = sp.expand(m*(m - 1)*(m - 2) + 5*m*(m - 1) + 7*m + 8); print('예제1 보조:', aux, '=', sp.factor(aux))
assert sp.factor(aux) == (m + 2)*(m**2 + 4)
for Y in [x**-2, sp.cos(2*sp.log(x)), sp.sin(2*sp.log(x))]:
    assert sp.simplify(EC(1, 5, 7, 8, Y)) == 0
for Y in [x**2, sp.cos(2*x), sp.cos(sp.log(x))]:
    assert sp.simplify(EC(1, 5, 7, 8, Y)) != 0
# 예제 2: x^3y''' - 3x^2y'' + 6xy' - 6y = x^2  ->  y_p = -x^2 ln x  (r = 1/x)
yp = -x**2*sp.log(x)
assert sp.simplify(EC(1, -3, 6, -6, yp) - x**2) == 0
for W in [x**2*sp.log(x), -x**2, -x**2*sp.log(x)/2]:
    assert sp.simplify(EC(1, -3, 6, -6, W) - x**2) != 0
ys = [x, x**2, x**3]; M = sp.Matrix([[f.diff(x, i) for f in ys] for i in range(3)]); Wr = sp.simplify(M.det())
assert Wr == 2*x**3
r = x**2/x**3; yp2 = 0
for k in range(3):
    Mk = M.copy(); Mk[:, k] = sp.Matrix([0, 0, 1]); yp2 += ys[k]*sp.integrate(sp.simplify(Mk.det()*r/Wr), x)
print('매개변수 y_p =', sp.expand(yp2)); assert sp.simplify(yp2 - yp) == 0
# 기존 문제 보조방정식 (m - 1)(m^2 + 1)
assert sp.factor(sp.expand(m*(m-1)*(m-2) + 2*m*(m-1) + m - 1)) == (m - 1)*(m**2 + 1)
print('verify19c OK')
